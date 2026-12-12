import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import {
  annulRequests,
  drawRequests,
  seedBlock,
  seedPrize,
  seedRaffle,
  setMockElegibles,
} from '@/mocks/handlers/raffles.handlers';
import { renderApp } from '@/test/render-app';

const SPACE = { key: ' ', code: 'Space' } as const;
const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init);
const blockButton = (n: number) => screen.getByRole('button', { name: new RegExp(`Bloque ${n}`) });

/** Bloque 1 sorteado (2 Termos) y bloque 2 pendiente (1 TV). */
function setup(estado: 'borrador' | 'abierto' | 'cerrado' = 'abierto') {
  const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado });
  const termo = seedPrize(sorteo.id, 'Termo UNO', 2);
  const tv = seedPrize(sorteo.id, 'Smart TV', 1);
  seedBlock(sorteo.id, { estado: 'sorteado', lugares: [[termo.id, 2]] });
  seedBlock(sorteo.id, { lugares: [[tv.id, 1]] });
  return sorteo;
}

async function openDraw(raffleId: string) {
  renderApp(`/tombola/${raffleId}`);
  await screen.findByTestId('draw-root');
}

describe('/tombola/$sorteoId: volver a sortear', () => {
  beforeEach(() => {
    setMockSession(true);
    setMockElegibles(87);
  });

  it('el botón solo aparece con un bloque sorteado elegido', async () => {
    await openDraw(setup().id);
    // Al abrir queda elegido el siguiente pendiente: no hay botón.
    expect(
      screen.queryByRole('button', { name: 'Volver a sortear el bloque' }),
    ).not.toBeInTheDocument();
    fireEvent.click(blockButton(1));
    expect(screen.getByRole('button', { name: 'Sorteado' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Volver a sortear el bloque' })).toBeEnabled();
    fireEvent.click(blockButton(2));
    expect(
      screen.queryByRole('button', { name: 'Volver a sortear el bloque' }),
    ).not.toBeInTheDocument();
  });

  it('no tiene atajo de teclado', async () => {
    await openDraw(setup().id);
    fireEvent.click(blockButton(1));
    for (const key of ['r', 'R', 'Delete', 'Backspace']) press({ key });
    expect(screen.queryByTestId('annul-confirm')).not.toBeInTheDocument();
    expect(annulRequests).toHaveLength(0);
  });

  it('pide confirmación con el texto de la spec, toma el foco y Espacio no la acepta', async () => {
    await openDraw(setup().id);
    fireEvent.click(blockButton(1));
    fireEvent.click(screen.getByRole('button', { name: 'Volver a sortear el bloque' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('¿Volver a sortear el Bloque 1?');
    expect(dialog).toHaveTextContent(
      'Se borran sus 2 ganadores y vuelven a participar. No queda registro.',
    );
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();

    press(SPACE);
    press({ key: 'Enter' });
    press({ key: 'ArrowRight' });
    expect(annulRequests).toHaveLength(0);
    expect(drawRequests).toHaveLength(0);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('Cancelar no anula nada', async () => {
    await openDraw(setup().id);
    fireEvent.click(blockButton(1));
    fireEvent.click(screen.getByRole('button', { name: 'Volver a sortear el bloque' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByText('Cancelar'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(annulRequests).toHaveLength(0);
    expect(blockButton(1)).toHaveTextContent('Sorteado');
  });

  it('al confirmar, el bloque queda pendiente y elegido, con las cifras al día; Espacio lo sortea', async () => {
    const sorteo = setup();
    await openDraw(sorteo.id);
    expect(screen.getByTestId('stat-ganadores')).toHaveTextContent('2');
    expect(screen.getByTestId('stat-elegibles')).toHaveTextContent('87');
    fireEvent.click(blockButton(1));
    fireEvent.click(screen.getByRole('button', { name: 'Volver a sortear el bloque' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Volver a sortear' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(annulRequests).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId('stat-ganadores')).toHaveTextContent('0'));
    expect(screen.getByTestId('stat-elegibles')).toHaveTextContent('89');
    expect(screen.getByTestId('stat-por-sortear')).toHaveTextContent('3');
    expect(blockButton(1)).toHaveAttribute('aria-current', 'true');
    expect(blockButton(1)).toHaveTextContent('Siguiente');
    expect(
      screen.queryByRole('button', { name: 'Volver a sortear el bloque' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sortear bloque' })).toBeEnabled();

    press(SPACE);
    await waitFor(() => expect(drawRequests).toHaveLength(1));
  });

  it.each([['borrador'], ['cerrado']] as const)(
    'con el sorteo en %s el botón está deshabilitado y avisa',
    async (estado) => {
      await openDraw(setup(estado).id);
      fireEvent.click(blockButton(1));
      expect(screen.getByRole('button', { name: 'Volver a sortear el bloque' })).toBeDisabled();
      expect(screen.getByTestId('draw-disabled-reason')).toHaveTextContent(
        `El sorteo está en ${estado}. Abrilo desde el panel para sortear.`,
      );
    },
  );
});
