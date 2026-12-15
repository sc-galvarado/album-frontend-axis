import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import {
  blockRequests,
  getMockBlocks,
  seedBlock,
  seedPrize,
  seedRaffle,
} from '@/mocks/handlers/raffles.handlers';
import { server } from '@/mocks/node';
import { renderApp } from '@/test/render-app';
import { xlsxFile } from '@/test/xlsx';

async function openRaffle(id: string) {
  renderApp(`/admin/sorteos/${id}/bloques`);
  await screen.findByTestId('prize-inventory', undefined, { timeout: 8000 });
}

const importButton = () => screen.queryByRole('button', { name: 'Importar premios desde Excel' });

/** Tres hojas: dos con premios y una de notas sin los encabezados. */
const BOOK = xlsxFile('premios.xlsx', [
  {
    name: 'Bloque 1',
    rows: [
      ['Cantidad', 'Descripción'],
      [3, 'Termo UNO'],
      [1, 'Smart TV'],
    ],
  },
  { name: 'Notas', rows: [['Premios 2026']] },
  {
    name: 'Bloque 2',
    rows: [
      ['Descripción', 'Cantidad'],
      ['termo uno', 2],
      ['Vale de compras', '4'],
    ],
  },
]);

async function chooseFile(file: File) {
  const user = userEvent.setup();
  await user.click(importButton() as HTMLElement);
  const dialog = await screen.findByTestId('import-prizes-dialog');
  await user.upload(within(dialog).getByTestId('import-prizes-input'), file);
  return { user, dialog };
}

describe('Importar premios desde Excel', () => {
  beforeEach(() => {
    setMockSession(true);
    blockRequests.length = 0;
  });

  it('el botón aparece solo en un sorteo editable y sin premios', async () => {
    const empty = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sin premios', estado: 'borrador' });
    await openRaffle(empty.id);
    expect(importButton()).toBeInTheDocument();
  });

  it('con premios el botón no aparece', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Con premios', estado: 'abierto' });
    seedPrize(sorteo.id, 'Termo UNO', 2);
    await openRaffle(sorteo.id);
    expect(importButton()).not.toBeInTheDocument();
  });

  it('con el sorteo cerrado el botón no aparece', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Cerrado', estado: 'cerrado' });
    await openRaffle(sorteo.id);
    expect(importButton()).not.toBeInTheDocument();
    expect(screen.getByText('Este sorteo no tiene premios.')).toBeInTheDocument();
  });

  it('explica el formato con un ejemplo y pide un .xlsx', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    await openRaffle(sorteo.id);
    await userEvent.setup().click(importButton() as HTMLElement);
    const dialog = await screen.findByTestId('import-prizes-dialog');
    expect(dialog).toHaveTextContent(
      'Cada hoja es un bloque, con las columnas Cantidad y Descripción',
    );
    expect(within(dialog).getByRole('table', { name: 'Ejemplo de una hoja' })).toBeInTheDocument();
    expect(within(dialog).getByTestId('import-prizes-input')).toHaveAttribute('accept', '.xlsx');
    expect(within(dialog).getByRole('button', { name: 'Importar' })).toBeDisabled();
  });

  it('lee todas las hojas y muestra "N hojas → N bloques, M premios" antes de importar', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    await openRaffle(sorteo.id);
    const { dialog } = await chooseFile(BOOK);
    const summary = await within(dialog).findByTestId('import-prizes-summary');
    expect(summary).toHaveTextContent('2 hojas → 2 bloques, 10 premios');
    const sheets = within(dialog).getAllByTestId('import-prizes-sheet');
    expect(sheets).toHaveLength(2);
    expect(sheets[0]).toHaveTextContent('Bloque 1');
    expect(sheets[0]).toHaveTextContent('4 unidades');
    expect(sheets[1]).toHaveTextContent('Bloque 2');
    expect(sheets[1]).toHaveTextContent('6 unidades');
    expect(within(dialog).getByTestId('import-prizes-skipped')).toHaveTextContent('Notas');
    expect(within(dialog).getByRole('button', { name: 'Importar' })).toBeEnabled();
    expect(blockRequests).toEqual([]);
  });

  it('un archivo sin las columnas se rechaza con el mensaje del archivo', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    await openRaffle(sorteo.id);
    const { dialog } = await chooseFile(
      xlsxFile('malo.xlsx', [{ name: 'A', rows: [['Nombre', 'Identidad']] }]),
    );
    expect(await within(dialog).findByTestId('import-prizes-file-error')).toHaveTextContent(
      'El archivo tiene que tener las columnas Cantidad y Descripción.',
    );
    expect(within(dialog).getByRole('button', { name: 'Importar' })).toBeDisabled();
  });

  it('importa: manda las filas crudas, cierra el diálogo, avisa con los warnings y deja los bloques listos', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    const success = vi.spyOn(toast, 'success');
    await openRaffle(sorteo.id);
    const { user, dialog } = await chooseFile(BOOK);
    await user.click(await within(dialog).findByRole('button', { name: 'Importar' }));

    await waitFor(() =>
      expect(screen.queryByTestId('import-prizes-dialog')).not.toBeInTheDocument(),
    );
    expect(blockRequests.at(-1)).toEqual({
      route: 'importar',
      body: {
        archivo: 'premios.xlsx',
        hojas: [
          {
            nombre: 'Bloque 1',
            filas: [
              { fila: 2, cantidad: 3, descripcion: 'Termo UNO' },
              { fila: 3, cantidad: 1, descripcion: 'Smart TV' },
            ],
          },
          { nombre: 'Notas', filas: [] },
          {
            nombre: 'Bloque 2',
            filas: [
              { fila: 2, cantidad: 2, descripcion: 'termo uno' },
              { fila: 3, cantidad: '4', descripcion: 'Vale de compras' },
            ],
          },
        ],
      },
    });
    expect(success).toHaveBeenCalledWith('Premios importados', {
      description:
        'Importamos 10 premios en 2 bloques. La hoja "Notas" no tiene premios y se salteó.',
    });
    // Los bloques aparecen en el panel, en modo Completo y listos para reconfigurar.
    await waitFor(() => expect(screen.getAllByTestId('block-card')).toHaveLength(2));
    expect(getMockBlocks(sorteo.id).map((block) => block.modo)).toEqual(['completo', 'completo']);
    expect(screen.getAllByTestId('prize-row')).toHaveLength(3);
    expect(screen.queryByTestId('block-mode-mark')).not.toBeInTheDocument();
    // Con premios, el botón ya no aparece.
    expect(importButton()).not.toBeInTheDocument();
    expect(screen.getByTestId('summary-sin-asignar')).toHaveTextContent('0');
  });

  it('con el 400 muestra la lista de errores legible y no crea nada', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    await openRaffle(sorteo.id);
    const padding = Array.from({ length: 4 }, () => [null, null]);
    const { user, dialog } = await chooseFile(
      xlsxFile('errores.xlsx', [
        {
          name: 'Bloque 1',
          rows: [
            ['Cantidad', 'Descripción'],
            [1, 'Termo UNO'],
          ],
        },
        {
          name: 'Bloque 2',
          rows: [
            ['Cantidad', 'Descripción'],
            [2, 'Vale'],
          ],
        },
        {
          name: 'Bloque 3',
          rows: [['Cantidad', 'Descripción'], ...padding, [3.5, 'Mochila'], [1, 'X']],
        },
      ]),
    );
    await user.click(await within(dialog).findByRole('button', { name: 'Importar' }));
    const errors = await within(dialog).findByTestId('import-prizes-errors');
    expect(errors).toHaveTextContent(
      'Hoja Bloque 3, fila 6: La cantidad tiene que ser un número entero entre 1 y 500.',
    );
    expect(errors).toHaveTextContent(
      'Hoja Bloque 3, fila 7: Escribí el nombre del premio (2 a 120 caracteres).',
    );
    expect(errors).toHaveTextContent('No se importó nada');
    // El diálogo sigue abierto y no se creó nada.
    expect(screen.getByTestId('import-prizes-dialog')).toBeInTheDocument();
    expect(getMockBlocks(sorteo.id)).toHaveLength(0);
    expect(screen.queryAllByTestId('block-card')).toHaveLength(0);
  });

  it('si el archivo suma más de 10.000 premios avisa y no deja importar', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    await openRaffle(sorteo.id);
    const { dialog } = await chooseFile(
      xlsxFile('enorme.xlsx', [
        {
          name: 'Bloque 1',
          rows: [
            ['Cantidad', 'Descripción'],
            [500, 'Termo UNO'],
            ...Array.from({ length: 20 }, (_, index) => [500, `Premio ${index + 2}`]),
          ],
        },
      ]),
    );
    expect(await within(dialog).findByTestId('import-prizes-file-error')).toHaveTextContent(
      /suma 10\.500 premios y el máximo es 10\.000/,
    );
    expect(within(dialog).getByRole('button', { name: 'Importar' })).toBeDisabled();
  });

  it('un 400 sin data.errores se muestra dentro del diálogo con su mensaje', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    server.use(
      http.post('/api/sorteos/:sorteoId/premios/importar', () =>
        HttpResponse.json(
          {
            message: 'El archivo no tiene premios.',
            data: null,
            title: 'Revisá el archivo',
            success: false,
            statusCode: 400,
          },
          { status: 400 },
        ),
      ),
    );
    await openRaffle(sorteo.id);
    const { user, dialog } = await chooseFile(BOOK);
    await user.click(await within(dialog).findByRole('button', { name: 'Importar' }));
    expect(await within(dialog).findByText('El archivo no tiene premios.')).toBeInTheDocument();
    expect(screen.getByTestId('import-prizes-dialog')).toBeInTheDocument();
  });

  it('el 409 muestra el toast de siempre y cierra el diálogo', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    const failure = vi.spyOn(toast, 'error');
    server.use(
      http.post('/api/sorteos/:sorteoId/premios/importar', () =>
        HttpResponse.json(
          {
            message: 'La importación es para cargar los premios de un sorteo vacío.',
            data: null,
            title: 'El sorteo ya tiene premios',
            success: false,
            statusCode: 409,
          },
          { status: 409 },
        ),
      ),
    );
    await openRaffle(sorteo.id);
    const { user, dialog } = await chooseFile(BOOK);
    await user.click(await within(dialog).findByRole('button', { name: 'Importar' }));
    await waitFor(() =>
      expect(failure).toHaveBeenCalledWith('El sorteo ya tiene premios', {
        description: 'La importación es para cargar los premios de un sorteo vacío.',
      }),
    );
    await waitFor(() =>
      expect(screen.queryByTestId('import-prizes-dialog')).not.toBeInTheDocument(),
    );
  });

  it('un bloque ya sembrado no cambia: el sorteo con bloques y sin premios sigue pudiendo importar', async () => {
    const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacío' });
    seedBlock(sorteo.id);
    await openRaffle(sorteo.id);
    expect(importButton()).toBeInTheDocument();
  });
});
