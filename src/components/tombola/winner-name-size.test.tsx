import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FiveByFiveStage } from '@/components/tombola/five-by-five-stage';
import { OneByOneStage } from '@/components/tombola/one-by-one-stage';
import { RevealOverlay } from '@/components/tombola/reveal-overlay';
import type { Ganador } from '@/types/raffles/raffles.type';

const SHORT = 'Ana Torres';
const LONG = 'KRISHNA LARISSA ALVARADO GONZALEZ DE LA CRUZ'; // 44 caracteres
const PRIZE = 'Smart TV 55 pulgadas';

function oneByOne(nombre: string) {
  render(
    <OneByOneStage
      label="Premio 1 de 3"
      prize={{ nombre: PRIZE, fotoUrl: null }}
      count={3}
      digits={['0', '4', '7']}
      stopped={3}
      spinning={false}
      revealed={{ nombre, premio: PRIZE }}
      note={null}
      reduced
    />,
  );
}

describe('nombres largos del ganador', () => {
  it('1 a 1: el nombre corto se queda en 64 px', () => {
    oneByOne(SHORT);
    expect(screen.getByTestId('one-by-one-winner-name')).toHaveClass('text-[64px]');
  });

  it('1 a 1: con 44 caracteres baja de tamaño, se limita a 2 líneas y el premio sigue en el DOM', () => {
    expect(LONG).toHaveLength(44);
    oneByOne(LONG);
    const name = screen.getByTestId('one-by-one-winner-name');
    expect(name).toHaveClass('text-[42px]', 'line-clamp-2', 'text-balance');
    expect(name).toHaveTextContent(LONG);
    expect(screen.getByTestId('one-by-one-winner')).toHaveTextContent(PRIZE);
  });

  it('1 a 1: los largos intermedios usan 52 px y los largos 42 px', () => {
    oneByOne('Krishna Larissa Alvarado Gonzalez'); // 33 caracteres
    expect(screen.getByTestId('one-by-one-winner-name')).toHaveClass('text-[42px]');
    document.body.innerHTML = '';
    oneByOne('Krishna Larissa Alvarado Gz'); // 27 caracteres
    expect(screen.getByTestId('one-by-one-winner-name')).toHaveClass('text-[52px]');
  });

  it('5 a 5: el nombre largo baja a 30 px en hasta 2 líneas y mantiene el premio', () => {
    render(
      <FiveByFiveStage
        label="Tirada 1 de 1"
        count={3}
        note={null}
        reduced
        rows={[
          {
            digits: ['0', '4', '7'],
            stopped: 3,
            spinning: false,
            revealed: { nombre: LONG, premio: PRIZE },
          },
          {
            digits: ['0', '8', '4'],
            stopped: 3,
            spinning: false,
            revealed: { nombre: SHORT, premio: PRIZE },
          },
        ]}
      />,
    );
    const [long, short] = screen.getAllByTestId('five-winner-name');
    expect(long).toHaveClass('text-[30px]', 'line-clamp-2');
    expect(short).toHaveClass('text-[48px]');
    expect(screen.getAllByTestId('five-winner-prize')).toHaveLength(2);
  });

  it('revelación: nombre corto en 84 px y largo en 42 px, con el premio a la vista', () => {
    const winner = (nombre: string): Ganador => ({
      orden: 1,
      boleto: 47,
      nombre,
      premio: { id: 'z1', nombre: PRIZE, fotoUrl: null },
    });
    const view = render(
      <RevealOverlay numero={1} winners={[winner(SHORT)]} index={0} reduced onAdvance={() => {}} />,
    );
    expect(screen.getByTestId('reveal-name')).toHaveClass('text-[84px]');
    view.rerender(
      <RevealOverlay numero={1} winners={[winner(LONG)]} index={0} reduced onAdvance={() => {}} />,
    );
    expect(screen.getByTestId('reveal-name')).toHaveClass('text-[42px]');
    expect(screen.getByTestId('reveal-prize')).toHaveTextContent(PRIZE);
  });
});
