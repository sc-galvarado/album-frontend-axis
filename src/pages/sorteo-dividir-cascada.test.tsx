import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import {
  blockRequests,
  getMockBlocks,
  seedBlock,
  seedPrize,
  seedRaffle,
} from '@/mocks/handlers/raffles.handlers';
import { renderApp } from '@/test/render-app';

async function openRaffle(id: string) {
  renderApp(`/admin/sorteos/${id}/bloques`);
  await screen.findByTestId('prize-inventory', undefined, { timeout: 8000 });
}

/** Un sorteo con `places` lugares de un solo premio, todos sin asignar. */
function setup(places: number, estado: 'borrador' | 'cerrado' = 'borrador') {
  const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado });
  const premio = seedPrize(sorteo.id, 'Vale de compras', places);
  return { sorteo, premio };
}

const steps = () => screen.getAllByTestId('split-step');
const preview = () => screen.getByTestId('split-preview');
const mode = (container: HTMLElement, label: string, name: string) =>
  within(within(container).getByRole('group', { name: label })).getByRole('button', { name });
const sizeInput = (n: number) => screen.getByLabelText(`Tamaño del escalón ${n}`);
const addStep = () => screen.getByRole('button', { name: /Agregar escalón|Máximo 5 escalones/ });
const run = () => screen.getByRole('button', { name: 'Dividir automáticamente' });

describe('Dividir automáticamente en cascada', () => {
  beforeEach(() => {
    setMockSession(true);
    blockRequests.length = 0;
  });

  it('por defecto es un escalón "10 · Completo" y sobrantes Completo, con su vista previa', async () => {
    const { sorteo } = setup(57);
    await openRaffle(sorteo.id);
    expect(steps()).toHaveLength(1);
    expect(sizeInput(1)).toHaveValue('10');
    expect(mode(steps()[0] as HTMLElement, 'Modo del escalón 1', 'Completo')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      mode(screen.getByTestId('split-leftover'), 'Modo de los sobrantes', 'Completo'),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('split-step-out')).toHaveTextContent('→ 5 bloques (50 premios)');
    expect(screen.getByTestId('split-leftover-out')).toHaveTextContent('→ 1 bloque de 7');
    expect(preview()).toHaveTextContent('Salen 6 bloques: 5 de 10 (Completo), 1 de 7 (Completo).');
  });

  it('arma la cascada del ejemplo (57 → 5 de 10, 1 de 5 en 5 a 5, 1 de 2 en 1 a 1) y manda ese body', async () => {
    const { sorteo } = setup(57);
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    await user.click(addStep());
    expect(steps()).toHaveLength(2);
    await user.clear(sizeInput(2));
    await user.type(sizeInput(2), '5');
    await user.click(mode(steps()[1] as HTMLElement, 'Modo del escalón 2', '5 a 5'));
    await user.click(mode(screen.getByTestId('split-leftover'), 'Modo de los sobrantes', '1 a 1'));
    expect(preview()).toHaveTextContent(
      'Salen 7 bloques: 5 de 10 (Completo), 1 de 5 (5 a 5), 1 de 2 (1 a 1).',
    );
    expect(screen.getAllByTestId('split-step-out')[1]).toHaveTextContent('→ 1 bloque (5 premios)');
    expect(screen.getByTestId('split-leftover-out')).toHaveTextContent('→ 1 bloque de 2');

    await user.click(run());
    await waitFor(() => expect(screen.getAllByTestId('block-card')).toHaveLength(7));
    expect(blockRequests[0]).toEqual({
      route: 'dividir',
      body: {
        escalones: [
          { tamano: 10, modo: 'completo' },
          { tamano: 5, modo: 'cinco-a-cinco' },
        ],
        sobrantes: 'uno-a-uno',
      },
    });
    // La respuesta del backend es la verdad: cada bloque con su modo y su marca.
    expect(getMockBlocks(sorteo.id).map((block) => block.modo)).toEqual([
      'completo',
      'completo',
      'completo',
      'completo',
      'completo',
      'cinco-a-cinco',
      'uno-a-uno',
    ]);
    const marks = screen.getAllByTestId('block-mode-mark').map((mark) => mark.textContent);
    expect(marks).toEqual(['5 a 5', '1 a 1']);
  });

  it('los otros dos ejemplos: 7 con [10] → un bloque de 7; 6 con [3 en 1 a 1] → 3 y 3', async () => {
    const seven = setup(7);
    await openRaffle(seven.sorteo.id);
    expect(preview()).toHaveTextContent('Salen 1 bloque: 1 de 7 (Completo).');
    expect(screen.getByTestId('split-step-out')).toHaveTextContent('→ Ninguno');
  });

  it('6 premios con un escalón 3 · 1 a 1: dos bloques y sin sobrantes', async () => {
    const six = setup(6);
    await openRaffle(six.sorteo.id);
    const user = userEvent.setup();
    await user.clear(sizeInput(1));
    await user.type(sizeInput(1), '3');
    await user.click(mode(steps()[0] as HTMLElement, 'Modo del escalón 1', '1 a 1'));
    expect(preview()).toHaveTextContent('Salen 2 bloques: 2 de 3 (1 a 1).');
    expect(screen.getByTestId('split-leftover-out')).toHaveTextContent('→ Ninguno');
    await user.click(run());
    await waitFor(() => expect(screen.getAllByTestId('block-card')).toHaveLength(2));
    expect(blockRequests[0]).toEqual({
      route: 'dividir',
      body: { escalones: [{ tamano: 3, modo: 'uno-a-uno' }], sobrantes: 'completo' },
    });
  });

  it('agrega hasta 5 escalones y quita cada uno con ✕, siempre que quede al menos uno', async () => {
    const { sorteo } = setup(20);
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Quitar el escalón 1' })).toBeDisabled();
    for (let index = 0; index < 4; index += 1) await user.click(addStep());
    expect(steps()).toHaveLength(5);
    expect(addStep()).toBeDisabled();
    expect(addStep()).toHaveTextContent('Máximo 5 escalones');

    await user.clear(sizeInput(3));
    await user.type(sizeInput(3), '7');
    await user.click(screen.getByRole('button', { name: 'Quitar el escalón 2' }));
    expect(steps()).toHaveLength(4);
    // Se quitó el escalón 2 y el que tenía 7 quedó segundo.
    expect(sizeInput(2)).toHaveValue('7');
    expect(addStep()).toBeEnabled();
    for (let index = 0; index < 3; index += 1) {
      await user.click(screen.getByRole('button', { name: 'Quitar el escalón 1' }));
    }
    expect(steps()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Quitar el escalón 1' })).toBeDisabled();
  });

  it('un tamaño fuera de 1 a 100 se marca con el mensaje de siempre y no manda nada', async () => {
    const { sorteo } = setup(10);
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    for (const bad of ['0', '101', '3.5', '']) {
      await user.clear(sizeInput(1));
      if (bad) await user.type(sizeInput(1), bad);
      expect(
        await screen.findByText(
          'El tamaño del bloque tiene que ser un número entero entre 1 y 100.',
        ),
      ).toBeInTheDocument();
      expect(sizeInput(1)).toHaveAttribute('aria-invalid', 'true');
      expect(run()).toBeDisabled();
      expect(screen.queryByTestId('split-preview')).not.toBeInTheDocument();
    }
    expect(blockRequests).toEqual([]);
  });

  it('con bloques pendientes pide confirmar y manda la cascada elegida', async () => {
    const { sorteo } = setup(4);
    seedBlock(sorteo.id);
    seedBlock(sorteo.id);
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    await user.click(mode(screen.getByTestId('split-leftover'), 'Modo de los sobrantes', '5 a 5'));
    await user.click(run());
    expect(
      await screen.findByText('Se rearman los 2 bloques pendientes. Los sorteados no se tocan.'),
    ).toBeInTheDocument();
    expect(blockRequests).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Dividir' }));
    await waitFor(() => expect(screen.getAllByTestId('block-card')).toHaveLength(1));
    expect(blockRequests[0]).toEqual({
      route: 'dividir',
      body: { escalones: [{ tamano: 10, modo: 'completo' }], sobrantes: 'cinco-a-cinco' },
    });
    expect(screen.getByTestId('block-mode-mark')).toHaveTextContent('5 a 5');
  });

  it('"Volver a lo de antes" deja 10 · Completo y sobrantes Completo', async () => {
    const { sorteo } = setup(30);
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    await user.click(addStep());
    await user.click(mode(screen.getByTestId('split-leftover'), 'Modo de los sobrantes', '1 a 1'));
    await user.click(screen.getByRole('button', { name: /Volver a lo de antes/ }));
    expect(steps()).toHaveLength(1);
    expect(sizeInput(1)).toHaveValue('10');
    expect(
      mode(screen.getByTestId('split-leftover'), 'Modo de los sobrantes', 'Completo'),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('con el sorteo cerrado no se puede dividir', async () => {
    const { sorteo } = setup(10, 'cerrado');
    await openRaffle(sorteo.id);
    expect(run()).toBeDisabled();
    expect(addStep()).toBeDisabled();
  });
});
