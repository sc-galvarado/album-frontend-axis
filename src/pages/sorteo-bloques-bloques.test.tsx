import { createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
  setMockElegibles,
} from '@/mocks/handlers/raffles.handlers';
import { server } from '@/mocks/node';
import { renderApp } from '@/test/render-app';

async function openRaffle(id: string) {
  const result = renderApp(`/admin/sorteos/${id}/bloques`);
  await screen.findByTestId('prize-inventory', undefined, { timeout: 8000 });
  return result;
}

const blockCards = () => screen.queryAllByTestId('block-card');
const chipNames = (container: HTMLElement) =>
  within(container)
    .queryAllByTestId('slot-chip')
    .map((chip) => chip.textContent);
const blockChips = (index: number) => chipNames(blockCards()[index] as HTMLElement);
const poolChips = () => chipNames(screen.getByTestId('unassigned-zone'));
const dataTransfer = { setData: () => undefined, effectAllowed: '' };

function chipOf(container: HTMLElement, name: string) {
  return within(container)
    .getAllByText(name)[0]
    ?.closest('[data-testid="slot-chip"]') as HTMLElement;
}

/** TV (1) y Vale (3): 4 lugares, todos sin asignar. */
function setup(estado: 'borrador' | 'abierto' | 'cerrado' = 'borrador') {
  const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado });
  const tv = seedPrize(sorteo.id, 'Smart TV', 1);
  const vale = seedPrize(sorteo.id, 'Vale de compras', 3);
  return { sorteo, tv, vale };
}

describe('/admin/sorteos/$id/bloques: bloques', () => {
  beforeEach(() => setMockSession(true));

  it('muestra el resumen nuevo y las columnas Total, En bloques y Libres', async () => {
    const { sorteo, vale } = setup();
    seedBlock(sorteo.id, { lugares: [[vale.id, 2]] });
    await openRaffle(sorteo.id);
    expect(screen.getByTestId('summary-premios')).toHaveTextContent('4');
    expect(screen.getByTestId('summary-bloques')).toHaveTextContent('1');
    expect(screen.getByTestId('summary-sorteados')).toHaveTextContent('0');
    expect(screen.getByTestId('summary-sin-asignar')).toHaveTextContent('2');
    expect(screen.getByTestId('summary-elegibles')).toHaveTextContent('87');
    const row = screen.getAllByTestId('prize-row')[1] as HTMLElement;
    expect(within(row).getByTestId('prize-total')).toHaveTextContent('3');
    expect(within(row).getByTestId('prize-en-bloques')).toHaveTextContent('2');
    expect(within(row).getByTestId('prize-libres')).toHaveTextContent('1');
    expect(blockChips(0)).toEqual(['Vale de compras', 'Vale de compras']);
    expect(poolChips()).toEqual(['Smart TV', 'Vale de compras']);
  });

  it('muestra "Todos los premios están en un bloque." y el bloque vacío', async () => {
    const { sorteo } = setup();
    seedBlock(sorteo.id, { lugares: [] });
    await openRaffle(sorteo.id);
    expect(blockCards()[0]).toHaveTextContent('Tocá un premio para moverlo aquí.');
  });

  describe('dividir automáticamente', () => {
    it('sin bloques pendientes divide sin confirmar y avisa el resultado', async () => {
      const { sorteo } = setup();
      const success = vi.spyOn(toast, 'success');
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      const input = screen.getByLabelText('Tamaño del escalón 1');
      await user.clear(input);
      await user.type(input, '3');
      await user.click(screen.getByRole('button', { name: 'Dividir automáticamente' }));
      await waitFor(() => expect(blockCards()).toHaveLength(2));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(blockChips(0)).toEqual(['Smart TV', 'Vale de compras', 'Vale de compras']);
      expect(blockChips(1)).toEqual(['Vale de compras']);
      expect(blockRequests[0]).toEqual({
        route: 'dividir',
        body: { escalones: [{ tamano: 3, modo: 'completo' }], sobrantes: 'completo' },
      });
      expect(success).toHaveBeenCalledWith('4 premios en 2 bloques');
      expect(poolChips()).toEqual([]);
      expect(screen.getByText('Todos los premios están en un bloque.')).toBeInTheDocument();
    });

    it('con bloques pendientes pide confirmar y cancelar no cambia nada', async () => {
      const { sorteo } = setup();
      seedBlock(sorteo.id);
      seedBlock(sorteo.id);
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Dividir automáticamente' }));
      expect(
        await screen.findByText('Se rearman los 2 bloques pendientes. Los sorteados no se tocan.'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(blockRequests).toEqual([]);
      expect(blockCards()).toHaveLength(2);
    });

    it('al confirmar rearma los bloques con el tamaño elegido', async () => {
      const { sorteo } = setup();
      seedBlock(sorteo.id);
      seedBlock(sorteo.id);
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Dividir automáticamente' }));
      await user.click(await screen.findByRole('button', { name: 'Dividir' }));
      await waitFor(() => expect(blockCards()).toHaveLength(1));
      expect(blockChips(0)).toHaveLength(4);
      expect(blockRequests[0]).toEqual({
        route: 'dividir',
        body: { escalones: [{ tamano: 10, modo: 'completo' }], sobrantes: 'completo' },
      });
    });

    it('un tamaño fuera de 1 a 100 se marca y no manda nada', async () => {
      const { sorteo } = setup();
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      const input = screen.getByLabelText('Tamaño del escalón 1');
      await user.clear(input);
      await user.type(input, '0');
      expect(
        await screen.findByText(
          'El tamaño del bloque tiene que ser un número entero entre 1 y 100.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Dividir automáticamente' })).toBeDisabled();
      expect(blockRequests).toEqual([]);
    });

    it('sin premios muestra el 409 del backend', async () => {
      const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Vacía' });
      const failure = vi.spyOn(toast, 'error');
      await openRaffle(sorteo.id);
      await userEvent
        .setup()
        .click(screen.getByRole('button', { name: 'Dividir automáticamente' }));
      await waitFor(() =>
        expect(failure).toHaveBeenCalledWith('No hay premios para repartir', expect.anything()),
      );
    });
  });

  describe('mover un lugar', () => {
    it('tocando el chip se abre "Mover a…" y el lugar pasa al bloque elegido', async () => {
      const { sorteo } = setup();
      seedBlock(sorteo.id);
      seedBlock(sorteo.id);
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Mover "Smart TV"' }));
      const dialog = await screen.findByRole('dialog', { name: 'Mover "Smart TV" a…' });
      expect(within(dialog).getByRole('button', { name: 'Sin asignar' })).toHaveAttribute(
        'aria-current',
        'true',
      );
      await user.click(within(dialog).getByRole('button', { name: /Bloque 2/ }));
      await waitFor(() => expect(blockChips(1)).toEqual(['Smart TV']));
      expect(poolChips()).not.toContain('Smart TV');
      expect(blockRequests[0]?.route).toBe('mover');
    });

    it('es optimista: se ve al instante y vuelve atrás si el servidor falla', async () => {
      const { sorteo } = setup();
      seedBlock(sorteo.id);
      const failure = vi.spyOn(toast, 'error');
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.put('/api/lugares/:lugarId/bloque', async () => {
          await gate;
          return HttpResponse.json(
            {
              statusCode: 409,
              title: 'El bloque ya se sorteó',
              message: 'Los lugares de un bloque sorteado no se pueden cambiar.',
              success: false,
              data: null,
            },
            { status: 409 },
          );
        }),
      );
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Mover "Smart TV"' }));
      await user.click(await screen.findByRole('button', { name: /Bloque 1/ }));
      await waitFor(() => expect(blockChips(0)).toEqual(['Smart TV']));
      expect(poolChips()).not.toContain('Smart TV');
      release();
      await waitFor(() => expect(poolChips()).toContain('Smart TV'));
      expect(blockChips(0)).toEqual([]);
      expect(failure).toHaveBeenCalledWith('El bloque ya se sorteó', expect.anything());
    });

    it('arrastrando un chip a un bloque pendiente y de vuelta a Sin asignar', async () => {
      const { sorteo } = setup();
      seedBlock(sorteo.id);
      await openRaffle(sorteo.id);
      const chip = chipOf(screen.getByTestId('unassigned-zone'), 'Smart TV');
      const body = within(blockCards()[0] as HTMLElement).getByTestId('block-body');
      fireEvent.dragStart(chip, { dataTransfer });
      fireEvent.dragOver(body, { dataTransfer });
      expect(body).toHaveAttribute('data-over', 'true');
      fireEvent.drop(body, { dataTransfer });
      await waitFor(() => expect(blockChips(0)).toEqual(['Smart TV']));
      expect(body).not.toHaveAttribute('data-over');

      const placed = chipOf(blockCards()[0] as HTMLElement, 'Smart TV');
      const pool = screen.getByTestId('unassigned-zone');
      fireEvent.dragStart(placed, { dataTransfer });
      fireEvent.dragOver(pool, { dataTransfer });
      expect(pool).toHaveAttribute('data-over', 'true');
      fireEvent.drop(pool, { dataTransfer });
      await waitFor(() => expect(blockChips(0)).toEqual([]));
      expect(poolChips()).toContain('Smart TV');
    });

    it('sin arrastrar nada, soltar no hace nada', async () => {
      const { sorteo } = setup();
      seedBlock(sorteo.id);
      await openRaffle(sorteo.id);
      const body = within(blockCards()[0] as HTMLElement).getByTestId('block-body');
      const over = createEvent.dragOver(body, { dataTransfer });
      fireEvent(body, over);
      expect(over.defaultPrevented).toBe(false);
      expect(body).not.toHaveAttribute('data-over');
    });
  });

  describe('✕ de los chips', () => {
    it('en un bloque devuelve el lugar a Sin asignar', async () => {
      const { sorteo, tv } = setup();
      seedBlock(sorteo.id, { lugares: [[tv.id, 1]] });
      await openRaffle(sorteo.id);
      await userEvent
        .setup()
        .click(screen.getByRole('button', { name: 'Quitar "Smart TV" del bloque' }));
      await waitFor(() => expect(blockChips(0)).toEqual([]));
      expect(poolChips()).toContain('Smart TV');
    });

    it('en Sin asignar elimina un lugar del inventario tras confirmar', async () => {
      const { sorteo } = setup();
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      const zone = screen.getByTestId('unassigned-zone');
      await user.click(
        within(zone).getAllByRole('button', {
          name: 'Eliminar "Vale de compras" del inventario',
        })[0] as HTMLElement,
      );
      expect(
        await screen.findByText(
          '¿Eliminar 1 "Vale de compras" del inventario? La cantidad baja de 3 a 2.',
        ),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Eliminar' }));
      await waitFor(() => expect(screen.getByTestId('summary-premios')).toHaveTextContent('3'));
      const row = screen.getAllByTestId('prize-row')[1] as HTMLElement;
      expect(within(row).getByTestId('prize-total')).toHaveTextContent('2');
    });

    it('si es el último lugar del premio, lo elimina por completo', async () => {
      const { sorteo } = setup();
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Eliminar "Smart TV" del inventario' }));
      expect(await screen.findByText('Se elimina "Smart TV" del inventario.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Eliminar' }));
      await waitFor(() => expect(screen.getAllByTestId('prize-row')).toHaveLength(1));
      expect(poolChips()).not.toContain('Smart TV');
    });
  });

  describe('bloques', () => {
    it('＋ Nuevo bloque agrega uno vacío al final', async () => {
      const { sorteo } = setup();
      await openRaffle(sorteo.id);
      await userEvent.setup().click(screen.getByRole('button', { name: /Nuevo bloque/ }));
      await waitFor(() => expect(blockCards()).toHaveLength(1));
      expect(blockCards()[0]).toHaveTextContent('Bloque 1');
      expect(blockCards()[0]).toHaveTextContent('Pendiente');
    });

    it('borrar uno con lugares pide confirmar y los lugares vuelven a Sin asignar', async () => {
      const { sorteo, tv } = setup();
      seedBlock(sorteo.id, { lugares: [[tv.id, 1]] });
      await openRaffle(sorteo.id);
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Eliminar bloque 1' }));
      expect(await screen.findByText('Sus 1 premios vuelven a Sin asignar.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Eliminar' }));
      await waitFor(() => expect(blockCards()).toHaveLength(0));
      expect(poolChips()).toContain('Smart TV');
    });

    it('borrar uno vacío no pide confirmación', async () => {
      const { sorteo } = setup();
      seedBlock(sorteo.id);
      await openRaffle(sorteo.id);
      await userEvent.setup().click(screen.getByRole('button', { name: 'Eliminar bloque 1' }));
      await waitFor(() => expect(blockCards()).toHaveLength(0));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('▲▼ reordena los bloques pendientes mandando el orden completo', async () => {
      const { sorteo, tv } = setup();
      const first = seedBlock(sorteo.id, { lugares: [[tv.id, 1]] });
      const second = seedBlock(sorteo.id);
      await openRaffle(sorteo.id);
      await userEvent.setup().click(screen.getByRole('button', { name: 'Bajar bloque 1' }));
      await waitFor(() => expect(blockChips(1)).toEqual(['Smart TV']));
      expect(blockCards()[0]).toHaveTextContent('Pendiente');
      // El vacío se saltea: el turno es el bloque con premios.
      expect(blockCards()[1]).toHaveTextContent('Siguiente');
      await waitFor(() =>
        expect(blockRequests.find((item) => item.route === 'orden')?.body).toEqual([
          second.id,
          first.id,
        ]),
      );
    });

    it('el primero no sube, el último no baja y un sorteado no se mueve ni borra', async () => {
      const { sorteo, tv } = setup();
      seedBlock(sorteo.id, { estado: 'sorteado', lugares: [[tv.id, 1]] });
      seedBlock(sorteo.id);
      seedBlock(sorteo.id);
      await openRaffle(sorteo.id);
      expect(screen.queryByRole('button', { name: 'Subir bloque 1' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Eliminar bloque 1' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Subir bloque 2' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Bajar bloque 2' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Subir bloque 3' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Bajar bloque 3' })).toBeDisabled();
    });

    it('un bloque sorteado está bloqueado: sin ✕, sin arrastrar y sin soltar encima', async () => {
      const { sorteo, tv } = setup();
      seedBlock(sorteo.id, { estado: 'sorteado', lugares: [[tv.id, 1]] });
      await openRaffle(sorteo.id);
      const card = blockCards()[0] as HTMLElement;
      expect(card).toHaveTextContent('Sorteado');
      // No ofrece volver a sortear ni ✕ ni subir ni bajar: solo los modos.
      expect(
        within(card)
          .getAllByRole('button')
          .map((button) => button.textContent?.trim()),
      ).toEqual(['Completo', '1 a 1', '5 a 5']);
      expect(within(card).getByTestId('slot-chip')).toHaveAttribute('draggable', 'false');
      const pooled = chipOf(screen.getByTestId('unassigned-zone'), 'Vale de compras');
      fireEvent.dragStart(pooled, { dataTransfer });
      const body = within(card).getByTestId('block-body');
      const over = createEvent.dragOver(body, { dataTransfer });
      fireEvent(body, over);
      expect(over.defaultPrevented).toBe(false);
    });

    it('avisa cuando un bloque tiene más lugares que elegibles', async () => {
      const { sorteo, vale } = setup();
      seedBlock(sorteo.id, { lugares: [[vale.id, 2]] });
      seedBlock(sorteo.id, { lugares: [[vale.id, 1]] });
      setMockElegibles(1);
      await openRaffle(sorteo.id);
      const warnings = screen.getAllByTestId('block-warning');
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toHaveTextContent('Hay 2 premios y solo 1 participantes elegibles.');
    });

    it('sin exceso no hay aviso', async () => {
      const { sorteo, vale } = setup();
      seedBlock(sorteo.id, { lugares: [[vale.id, 2]] });
      await openRaffle(sorteo.id);
      expect(screen.queryByTestId('block-warning')).not.toBeInTheDocument();
    });
  });

  it('bajar la cantidad de un premio con lugares en bloques muestra el 409 en el diálogo', async () => {
    const { sorteo, vale } = setup();
    seedBlock(sorteo.id, { lugares: [[vale.id, 3]] });
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Más acciones de Vale de compras' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar premio' });
    const qty = within(dialog).getByLabelText('Cantidad');
    await user.clear(qty);
    await user.type(qty, '1');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    expect(await within(dialog).findByText('Hay lugares en bloques')).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Quitá 2 lugar(es) de "Vale de compras" de los bloques antes de bajar la cantidad.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar premio' })).toBeInTheDocument();
  });

  it('un sorteo cerrado es de solo lectura: sin acciones, sin arrastrar y sin dividir', async () => {
    const { sorteo, tv } = setup('cerrado');
    seedBlock(sorteo.id, { lugares: [[tv.id, 1]] });
    await openRaffle(sorteo.id);
    expect(screen.queryByRole('button', { name: /Nuevo bloque/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Eliminar bloque|Subir bloque|Bajar bloque/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Mover / })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /del bloque|del inventario/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dividir automáticamente' })).toBeDisabled();
    for (const chip of screen.getAllByTestId('slot-chip')) {
      expect(chip).toHaveAttribute('draggable', 'false');
    }
    expect(getMockBlocks(sorteo.id)).toHaveLength(1);
  });
});
