import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { LogoUnoBadge } from '@/components/brand/logo-uno';
import { ANNOUNCE_CANCEL_ATTR, BlockAnnounce } from '@/components/tombola/block-announce';
import { WinnersPanel } from '@/components/tombola/draw-panels';
import { Confetti, type ConfettiBurst } from '@/components/tombola/confetti';
import { FiveByFiveStage, type FiveRowView } from '@/components/tombola/five-by-five-stage';
import { OneByOneStage } from '@/components/tombola/one-by-one-stage';
import { Kbd, RevealOverlay } from '@/components/tombola/reveal-overlay';
import { Tombola } from '@/components/tombola/tombola';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import {
  applyDrawResult,
  applyRoundResult,
  blockPrizeCount,
  blockSummary,
  initialSelection,
  selectableIds,
  stepSelection,
  turnBlock,
  isInProgress,
  needsAnnounce,
  nextPendingId,
  roundOf,
} from '@/features/raffles/draw-screen';
import {
  SPIN_MS,
  ballOutAt,
  drumEndsAt,
  fiveEndsAt,
  fiveDigitStopAt,
  fiveRevealAt,
  reelCount,
  reelStopAt,
  reelsEndAt,
  ticketDigits,
  ticketLabel,
} from '@/features/raffles/draw-timing';
import { useFullscreen } from '@/hooks/use-fullscreen';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { STAGE_HEIGHT, STAGE_WIDTH, useStageScale } from '@/hooks/use-stage-scale';
import { formatNumber } from '@/lib/format';
import { FIVE_BY_FIVE } from '@/schemas/raffles/raffles.schema';
import { cn } from '@/lib/utils';
import { useDrawBlockMutation } from '@/mutation/raffles/raffles.mutation';
import { raffleKeys } from '@/queries/raffles/raffles.queries';
import type { Ganador, PantallaTombola, ResultadoSorteo } from '@/types/raffles/raffles.type';

type Phase =
  | { kind: 'idle' }
  | { kind: 'requesting' }
  | {
      kind: 'reels';
      blockId: string;
      numero: number;
      winner: Ganador;
      terminado: boolean;
      count: number;
      prize: OneByOnePrize;
    }
  | {
      kind: 'five';
      blockId: string;
      numero: number;
      round: FiveRound;
      winners: Ganador[];
      terminado: boolean;
      count: number;
    }
  | { kind: 'tombola'; blockId: string; numero: number; winners: Ganador[] }
  | {
      kind: 'reveal';
      blockId: string;
      numero: number;
      winners: Ganador[];
      index: number;
    };

/** El premio de una tirada 1 a 1: `Premio 3 de 5`. */
interface OneByOnePrize {
  nombre: string;
  fotoUrl: string | null;
  numero: number;
  total: number;
}

/** La última tirada 1 a 1 ya revelada: se queda en pantalla hasta la siguiente. */
interface OneByOneShown {
  blockId: string;
  winner: Ganador;
  count: number;
  prize: OneByOnePrize;
}

/** `Tirada 2 de 3` de un bloque 5 a 5. */
interface FiveRound {
  numero: number;
  total: number;
}

/** La última tirada 5 a 5 ya revelada: sus filas se quedan en pantalla hasta la siguiente. */
interface FiveShown {
  blockId: string;
  winners: Ganador[];
  round: FiveRound;
  count: number;
}

interface Notice {
  title: string;
  message: string;
}

const LOST_UNKNOWN: Notice = {
  title: 'Se perdió la conexión',
  message:
    'No pudimos confirmar el sorteo. Recargá la pantalla para ver si el bloque quedó sorteado.',
};

const LOST_PENDING: Notice = {
  title: 'No se sorteó',
  message: 'El servidor no respondió y el bloque sigue pendiente. Probá de nuevo.',
};

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

const FORWARD_KEYS = new Set(['ArrowRight', 'PageDown', 'Enter', ' ']);
const BACK_KEYS = new Set(['ArrowLeft', 'PageUp']);

/**
 * La tómbola para proyectar: el escenario de 1920 x 1080 escalado a la ventana (o
 * apilado en el celular), con los bloques, el bloque actual con su tómbola y los ganadores.
 *
 * El sorteo lo hace el backend: al apretar Sortear, el resultado ya está guardado y la tómbola
 * solo muestra lo que devolvió `POST /api/bloques/:id/sortear`. Nunca se reintenta ese POST.
 */
export function DrawScreen({
  data,
  onReload,
}: {
  data: PantallaTombola;
  /** Vuelve a pedir la pantalla; `null` si falló. */
  onReload: () => Promise<PantallaTombola | null>;
}) {
  const raffleId = data.sorteo.id;
  const queryClient = useQueryClient();
  const draw = useDrawBlockMutation(raffleId);
  const reduced = useReducedMotion();
  const { fluid, scale } = useStageScale();
  const root = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(root);

  const [selectedId, setSelectedId] = useState<string | null>(() => initialSelection(data));
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [out, setOut] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [stopped, setStopped] = useState(0);
  const [shown, setShown] = useState<OneByOneShown | null>(null);
  const [fiveStops, setFiveStops] = useState<number[]>([]);
  const [fiveRevealed, setFiveRevealed] = useState(0);
  const [fiveShown, setFiveShown] = useState<FiveShown | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [lastDrawn, setLastDrawn] = useState<{ numero: number; winners: Ganador[] } | null>(null);
  // Los bloques ya anunciados en esta pantalla (al recargar se vuelven a anunciar) y el aviso abierto.
  const [announced, setAnnounced] = useState<string[]>([]);
  const [announcing, setAnnouncing] = useState<string | null>(null);
  const [burst, setBurst] = useState<ConfettiBurst | null>(null);
  const [drumRun, setDrumRun] = useState(0);
  const busy = useRef(false);
  const result = useRef<ResultadoSorteo | null>(null);
  const bursts = useRef(0);

  // Solo se elige un bloque sorteado o el que está en turno; si el elegido dejó de poder elegirse
  // (la pantalla se recargó), queda el bloque en turno.
  const selectable = selectableIds(data);
  const effectiveId =
    selectedId && selectable.includes(selectedId) ? selectedId : initialSelection(data);
  const selected = data.bloques.find((block) => block.id === effectiveId) ?? data.bloques[0];
  const turn = turnBlock(data);
  const open = data.sorteo.estado === 'abierto';
  const prizeCount = selected ? blockPrizeCount(selected) : 0;
  const drawn = selected?.estado === 'sorteado';
  const oneByOne = selected?.modo === 'uno-a-uno';
  const fiveByFive = selected?.modo === 'cinco-a-cinco';
  const nextRound = selected ? roundOf(selected) : null;
  const partial = !!selected && isInProgress(selected);
  const idle = phase.kind === 'idle';
  const canDraw = idle && open && !!selected && !drawn && prizeCount > 0;
  const announceOpen =
    announcing !== null && announcing === selected?.id && idle && open && needsAnnounce(selected);

  const confetti = useCallback(
    (count: number, origin?: ConfettiBurst['origin']) => {
      if (reduced) return;
      bursts.current += 1;
      setBurst({ id: bursts.current, count, origin });
    },
    [reduced],
  );

  const select = useCallback((id: string) => {
    setSelectedId(id);
    setNotice(null);
  }, []);

  /** Abre el aviso `Bloque N en turno` y deja el bloque anunciado. */
  const announce = useCallback((id: string) => {
    setAnnounced((current) => (current.includes(id) ? current : [...current, id]));
    setAnnouncing(id);
  }, []);

  /** Pasa solo a otro bloque (el siguiente pendiente): se elige y, si es nuevo, se anuncia. */
  const advanceTo = useCallback(
    (source: PantallaTombola, id: string) => {
      select(id);
      const block = source.bloques.find((item) => item.id === id);
      if (source.sorteo.estado === 'abierto' && needsAnnounce(block) && !announced.includes(id)) {
        announce(id);
      }
    },
    [announce, announced, select],
  );

  /** `↑` va al bloque sorteado anterior y `↓` al siguiente, como mucho hasta el bloque en turno. */
  const moveSelection = useCallback(
    (delta: 1 | -1) => {
      const next = stepSelection(data, selected?.id, delta);
      if (next) select(next);
    },
    [data, select, selected?.id],
  );

  /** La respuesta se perdió: se vuelve a pedir la pantalla y, si el bloque quedó sorteado, se revela. */
  const recover = useCallback(
    async (blockId: string, previousWinners: number) => {
      const fresh = await onReload();
      const block = fresh?.bloques.find((item) => item.id === blockId);
      const lastWinner = block?.ganadores[block.ganadores.length - 1];
      if (fresh && block?.modo === 'cinco-a-cinco' && block.ganadores.length > previousWinners) {
        // La tirada sí se guardó: se muestran sus filas ya reveladas, sin el giro.
        const recovered = block.ganadores.slice(previousWinners).sort((a, b) => a.orden - b.orden);
        setNotice(null);
        setFiveShown({
          blockId,
          winners: recovered,
          round: {
            numero: Math.floor(previousWinners / FIVE_BY_FIVE) + 1,
            total: Math.ceil(blockPrizeCount(block) / FIVE_BY_FIVE),
          },
          count: reelCount(fresh.boletoMaximo, ...recovered.map((winner) => winner.boleto)),
        });
        busy.current = false;
        setPhase({ kind: 'idle' });
        confetti(block.estado === 'sorteado' ? 260 : 150);
        return;
      }
      if (
        fresh &&
        block?.modo === 'uno-a-uno' &&
        lastWinner &&
        block.ganadores.length > previousWinners
      ) {
        // La tirada sí se guardó: se muestra el resultado sin el giro.
        setNotice(null);
        setShown({
          blockId,
          winner: lastWinner,
          count: reelCount(fresh.boletoMaximo, lastWinner.boleto),
          prize: {
            nombre: lastWinner.premio.nombre,
            fotoUrl: lastWinner.premio.fotoUrl,
            numero: block.ganadores.length,
            total: blockPrizeCount(block),
          },
        });
        busy.current = false;
        setPhase({ kind: 'idle' });
        confetti(block.estado === 'sorteado' ? 260 : 150);
        return;
      }
      if (block && block.estado === 'sorteado' && block.ganadores.length > 0) {
        setNotice(null);
        setPhase({
          kind: 'reveal',
          blockId,
          numero: block.numero,
          winners: block.ganadores,
          index: 0,
        });
        confetti(block.ganadores.length === 1 ? 260 : 110);
        return;
      }
      busy.current = false;
      setPhase({ kind: 'idle' });
      setNotice(fresh ? LOST_PENDING : LOST_UNKNOWN);
    },
    [confetti, onReload],
  );

  const startDraw = useCallback(() => {
    if (busy.current || !canDraw || !selected) return;
    busy.current = true;
    const blockId = selected.id;
    const previousWinners = selected.ganadores.length;
    const upcoming = selected.siguientePremio;
    const single = selected.modo === 'uno-a-uno';
    const five = selected.modo === 'cinco-a-cinco';
    const round = roundOf(selected);
    const blockPlaces = blockPrizeCount(selected);
    setNotice(null);
    if (five) setFiveShown(null); // el siguiente Espacio limpia las filas
    setPhase({ kind: 'requesting' });
    draw.mutate(blockId, {
      onSuccess: (response) => {
        result.current = response;
        const winner = response.ganadores[0];
        if (single && winner) {
          const count = reelCount(data.boletoMaximo, winner.boleto);
          setShown(null);
          setStopped(0);
          setPhase({
            kind: 'reels',
            blockId,
            numero: response.bloque.numero,
            winner,
            terminado: response.terminado === true,
            count,
            // El nombre y la foto del premio salen del ganador y no se muestran hasta que frena el rodillo.
            prize: {
              nombre: winner.premio.nombre,
              fotoUrl: winner.premio.fotoUrl,
              numero: upcoming?.numero ?? winner.orden,
              total: upcoming?.total ?? previousWinners + (response.restantes ?? 0) + 1,
            },
          });
          return;
        }
        const winners = [...response.ganadores].sort((a, b) => a.orden - b.orden);
        if (five && winners.length > 0) {
          const count = reelCount(data.boletoMaximo, ...winners.map((item) => item.boleto));
          setFiveRevealed(0);
          setFiveStops(winners.map(() => (reduced ? count : 0)));
          setPhase({
            kind: 'five',
            blockId,
            numero: response.bloque.numero,
            round: round ?? {
              numero: Math.floor(previousWinners / FIVE_BY_FIVE) + 1,
              total: Math.ceil(blockPlaces / FIVE_BY_FIVE),
            },
            winners,
            terminado: response.terminado === true,
            count,
          });
          return;
        }
        setOut(0);
        setSpinning(true);
        setDrumRun((value) => value + 1);
        setPhase({ kind: 'tombola', blockId, numero: response.bloque.numero, winners });
      },
      onError: (error) => {
        const info = getApiErrorInfo(error);
        if (info.status === 0) {
          void recover(blockId, previousWinners);
          return;
        }
        busy.current = false;
        setPhase({ kind: 'idle' });
        setNotice({ title: info.title, message: info.message });
        // Un 409 `Todavía no es su turno` (pantalla vieja o dos pestañas): el aviso queda a la
        // vista, se recarga y queda elegido el bloque en turno.
        void onReload().then((fresh) => {
          const turnId = fresh && info.status === 409 ? initialSelection(fresh) : null;
          if (turnId) setSelectedId(turnId);
        });
      },
    });
  }, [canDraw, data.boletoMaximo, draw, onReload, recover, reduced, selected]);

  // La tómbola: el bombo gira, salen las bolas una tras otra y se abre la revelación.
  useEffect(() => {
    if (phase.kind !== 'tombola') return;
    const total = phase.winners.length;
    const timers: number[] = [];
    if (!reduced) timers.push(window.setTimeout(() => setSpinning(false), SPIN_MS));
    for (let index = 0; index < total; index += 1) {
      timers.push(window.setTimeout(() => setOut(index + 1), ballOutAt(index, total, reduced)));
    }
    timers.push(
      window.setTimeout(
        () => {
          setPhase((current) =>
            current.kind === 'tombola' ? { ...current, kind: 'reveal', index: 0 } : current,
          );
          confetti(total === 1 ? 260 : 110);
        },
        drumEndsAt(total, reduced),
      ),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [phase, reduced, confetti]);

  /** Frenó el último rodillo: se guarda la tirada en la pantalla y se muestra al ganador. */
  const finishReels = () => {
    if (phase.kind !== 'reels') return;
    const response = result.current;
    result.current = null;
    if (response) {
      queryClient.setQueryData(raffleKeys.draw(raffleId), applyRoundResult(data, response));
    }
    setShown({
      blockId: phase.blockId,
      winner: phase.winner,
      count: phase.count,
      prize: phase.prize,
    });
    setPhase({ kind: 'idle' });
    busy.current = false;
    confetti(phase.terminado ? 260 : 150);
    void onReload();
  };
  const finishRef = useRef(finishReels);
  useEffect(() => {
    finishRef.current = finishReels;
  });

  /** Reveló la última fila: se guarda la tirada en la pantalla y las filas se quedan a la vista. */
  const finishFive = () => {
    if (phase.kind !== 'five') return;
    const response = result.current;
    result.current = null;
    if (response) {
      queryClient.setQueryData(raffleKeys.draw(raffleId), applyRoundResult(data, response));
    }
    setFiveShown({
      blockId: phase.blockId,
      winners: phase.winners,
      round: phase.round,
      count: phase.count,
    });
    setPhase({ kind: 'idle' });
    busy.current = false;
    if (phase.terminado) confetti(260);
    void onReload();
  };
  const finishFiveRef = useRef(finishFive);
  useEffect(() => {
    finishFiveRef.current = finishFive;
  });

  // Las filas 5 a 5: giran juntas y frenan de arriba a abajo (cada una, de izquierda a derecha).
  useEffect(() => {
    if (phase.kind !== 'five') return;
    const rows = phase.winners.length;
    const timers: number[] = [];
    if (!reduced) {
      for (let row = 0; row < rows; row += 1) {
        for (let digit = 0; digit < phase.count; digit += 1) {
          timers.push(
            window.setTimeout(
              () =>
                setFiveStops((current) =>
                  current.map((value, index) => (index === row ? digit + 1 : value)),
                ),
              fiveDigitStopAt(row, digit, false),
            ),
          );
        }
      }
    }
    for (let row = 0; row < rows; row += 1) {
      timers.push(
        window.setTimeout(
          () => {
            setFiveRevealed(row + 1);
            confetti(70, { x: 0.45, y: Math.min(0.9, 0.3 + row * 0.12) });
          },
          fiveRevealAt(row, phase.count, reduced),
        ),
      );
    }
    timers.push(
      window.setTimeout(() => finishFiveRef.current(), fiveEndsAt(rows, phase.count, reduced)),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [phase, reduced, confetti]);

  // El rodillo: giran juntos y frenan de izquierda a derecha; al frenar el último se revela.
  useEffect(() => {
    if (phase.kind !== 'reels') return;
    const timers: number[] = [];
    for (let index = 0; index < phase.count; index += 1) {
      timers.push(
        window.setTimeout(() => setStopped(index + 1), reelStopAt(index, phase.count, reduced)),
      );
    }
    timers.push(window.setTimeout(() => finishRef.current(), reelsEndAt(phase.count, reduced)));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [phase, reduced]);

  const closeReveal = useCallback(() => {
    if (phase.kind !== 'reveal') return;
    let next = data;
    if (result.current) {
      next = applyDrawResult(data, result.current);
      queryClient.setQueryData(raffleKeys.draw(raffleId), next);
    }
    result.current = null;
    setLastDrawn({ numero: phase.numero, winners: phase.winners });
    const upNext = nextPendingId(next);
    if (upNext) advanceTo(next, upNext);
    else setSelectedId(phase.blockId);
    setPhase({ kind: 'idle' });
    setOut(0);
    setDrumRun((value) => value + 1);
    busy.current = false;
    void onReload();
  }, [advanceTo, data, onReload, phase, queryClient, raffleId]);

  const step = useCallback(
    (delta: 1 | -1) => {
      if (phase.kind !== 'reveal') return;
      const index = phase.index + delta;
      if (index < 0) return;
      if (index >= phase.winners.length) {
        closeReveal();
        return;
      }
      setPhase({ ...phase, index });
      if (delta > 0) confetti(index === phase.winners.length - 1 ? 260 : 110);
    },
    [closeReveal, confetti, phase],
  );

  // Con la última tirada 1 a 1 o 5 a 5 ya a la vista, el siguiente Espacio pasa al siguiente bloque pendiente.
  const finishedBlock =
    !!selected && drawn && (fiveShown?.blockId === selected.id || shown?.blockId === selected.id);
  const goNext = useCallback(() => {
    const next = nextPendingId(data);
    if (next && next !== selected?.id) advanceTo(data, next);
  }, [advanceTo, data, selected?.id]);

  /** SORTEAR: un bloque nuevo que todavía no se anunció abre el aviso en lugar de sortear. */
  const requestDraw = useCallback(() => {
    if (busy.current || !canDraw || !selected) return;
    if (needsAnnounce(selected) && !announced.includes(selected.id)) {
      announce(selected.id);
      return;
    }
    startDraw();
  }, [announce, announced, canDraw, selected, startDraw]);

  const confirmAnnounce = useCallback(() => {
    setAnnouncing(null);
    startDraw();
  }, [startDraw]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      const key = event.key;
      if (announceOpen) {
        // El aviso del bloque en turno: Espacio y Enter sortean, Esc cierra y nada más hace nada.
        if (key === 'Escape') {
          event.preventDefault();
          setAnnouncing(null);
        } else if (FORWARD_KEYS.has(key) && (key === ' ' || key === 'Enter')) {
          event.preventDefault();
          if (event.repeat) return;
          if (
            event.target instanceof Element &&
            event.target.closest(`[${ANNOUNCE_CANCEL_ATTR}]`)
          ) {
            setAnnouncing(null);
          } else {
            confirmAnnounce();
          }
        } else if (
          key !== 'Tab' &&
          (BACK_KEYS.has(key) || FORWARD_KEYS.has(key) || key.startsWith('Arrow'))
        ) {
          event.preventDefault();
        }
        return;
      }
      const known =
        FORWARD_KEYS.has(key) ||
        BACK_KEYS.has(key) ||
        key === 'ArrowUp' ||
        key === 'ArrowDown' ||
        key.toLowerCase() === 'f';
      if (!known) return;
      event.preventDefault();
      if (
        phase.kind === 'requesting' ||
        phase.kind === 'tombola' ||
        phase.kind === 'reels' ||
        phase.kind === 'five'
      )
        return; // nada mientras corre
      if (phase.kind === 'reveal') {
        if (FORWARD_KEYS.has(key) && !event.repeat) step(1);
        else if (BACK_KEYS.has(key)) step(-1);
        return;
      }
      if (key.toLowerCase() === 'f') fullscreen.toggle();
      else if (key === 'ArrowUp') moveSelection(-1);
      else if (key === 'ArrowDown') moveSelection(1);
      else if (FORWARD_KEYS.has(key) && !event.repeat) {
        if (finishedBlock) goNext();
        else requestDraw();
      }
    };
    // El Espacio de un botón enfocado hace click al soltarse: se evita para no sortear dos veces.
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ' && !isTyping(event.target)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    announceOpen,
    confirmAnnounce,
    finishedBlock,
    fullscreen,
    goNext,
    moveSelection,
    phase,
    requestDraw,
    step,
  ]);

  // Qué se ve en la lista de ganadores.
  let winners: Ganador[] = [];
  let winnersTitle = 'Ganadores';
  if (phase.kind === 'tombola') {
    winners = [];
    winnersTitle = `Ganadores · Bloque ${phase.numero}`;
  } else if (phase.kind === 'reveal') {
    winners = phase.winners.slice(0, phase.index + 1);
    winnersTitle = `Ganadores · Bloque ${phase.numero}`;
  } else if (phase.kind === 'reels') {
    winners = selected?.ganadores ?? [];
    winnersTitle = `Ganadores · Bloque ${phase.numero}`;
  } else if (phase.kind === 'five') {
    // Las tiradas anteriores y, de arriba a abajo, las filas que ya frenaron en esta.
    winners = [...(selected?.ganadores ?? []), ...phase.winners.slice(0, fiveRevealed)];
    winnersTitle = `Ganadores · Bloque ${phase.numero}`;
  } else if ((drawn || partial) && selected) {
    winners = selected.ganadores;
    winnersTitle = `Ganadores · Bloque ${selected.numero}`;
  } else if (lastDrawn) {
    winners = lastDrawn.winners;
    winnersTitle = `Ganadores · Bloque ${lastDrawn.numero}`;
  }
  const winnersHint =
    phase.kind === 'tombola'
      ? 'Saliendo de la tómbola…'
      : phase.kind === 'reels'
        ? 'Girando el rodillo…'
        : phase.kind === 'five'
          ? 'Girando los rodillos…'
          : 'Salen de la lista y no vuelven a participar';

  const showWinners = winners.length > 0;
  const blockMark = !selected
    ? ''
    : selected.estado === 'sorteado'
      ? 'Sorteado'
      : isInProgress(selected)
        ? `En curso · ${selected.ganadores.length} de ${prizeCount}`
        : selected.id === turn?.id
          ? 'Siguiente'
          : 'Pendiente';

  const exits =
    phase.kind === 'tombola'
      ? phase.winners.slice(0, out).map((winner) => ticketLabel(winner.boleto))
      : phase.kind === 'reveal'
        ? phase.winners.map((winner) => ticketLabel(winner.boleto))
        : [];
  const drumTotal = phase.kind === 'tombola' || phase.kind === 'reveal' ? phase.winners.length : 0;

  let disabledReason: string | null = null;
  if (!open) {
    disabledReason = `El sorteo está en ${data.sorteo.estado}. Abrilo desde el panel para sortear.`;
  } else if (drawn && !turn) {
    disabledReason = 'Ya se sortearon todos los bloques';
  } else if (drawn) {
    disabledReason = `Este bloque ya se sorteó · ↓ vuelve al Bloque ${turn?.numero}`;
  } else if (selected && !drawn && prizeCount === 0) {
    disabledReason = 'Este bloque no tiene premios.';
  } else if (!selected) {
    disabledReason = 'No hay bloques. Armalos desde el panel del sorteo.';
  }

  const buttonLabel = drawn
    ? 'Sorteado'
    : phase.kind === 'requesting' || phase.kind === 'reels' || phase.kind === 'five'
      ? 'Sorteando…'
      : oneByOne
        ? 'Sortear premio'
        : fiveByFive
          ? `Sortear ${nextRound?.cantidad ?? FIVE_BY_FIVE}`
          : 'Sortear bloque';

  // Bloque 1 a 1: el rodillo, el premio de la tirada y, al frenar, el ganador.
  const shownHere = shown && shown.blockId === selected?.id ? shown : null;
  const reelsPhase = phase.kind === 'reels' ? phase : null;
  const reelsCount = reelsPhase?.count ?? shownHere?.count ?? reelCount(data.boletoMaximo);
  const reelsWinner = reelsPhase?.winner ?? shownHere?.winner ?? null;
  const reelsPrize = reelsPhase?.prize ?? shownHere?.prize ?? null;
  const upcoming = selected?.siguientePremio ?? null;
  // Antes de girar y mientras gira solo se ve `Premio 3 de 10`; el premio aparece al frenar.
  const stageLabel = reelsPrize
    ? `Premio ${reelsPrize.numero} de ${reelsPrize.total}`
    : upcoming
      ? `Premio ${upcoming.numero} de ${upcoming.total}`
      : null;
  const stagePrize = shownHere && !reelsPhase ? shownHere.prize : null;

  // Bloque 5 a 5: una fila de rodillos por ganador de la tirada, sin premios hasta que frenan.
  const fivePhase = phase.kind === 'five' ? phase : null;
  const fiveShownHere = fiveShown && fiveShown.blockId === selected?.id ? fiveShown : null;
  const fiveCount = fivePhase?.count ?? fiveShownHere?.count ?? reelCount(data.boletoMaximo);
  const fiveRows: FiveRowView[] = fivePhase
    ? fivePhase.winners.map((winner, index) => {
        const stopped = fiveStops[index] ?? 0;
        return {
          digits: ticketDigits(winner.boleto, fiveCount),
          stopped,
          spinning: !reduced && stopped < fiveCount,
          revealed:
            index < fiveRevealed ? { nombre: winner.nombre, premio: winner.premio.nombre } : null,
        };
      })
    : fiveShownHere
      ? fiveShownHere.winners.map((winner) => ({
          digits: ticketDigits(winner.boleto, fiveCount),
          stopped: fiveCount,
          spinning: false,
          revealed: { nombre: winner.nombre, premio: winner.premio.nombre },
        }))
      : Array.from({ length: nextRound?.cantidad ?? 0 }, () => ({
          digits: null,
          stopped: 0,
          spinning: false,
          revealed: null,
        }));
  const fiveRound = fivePhase?.round ?? fiveShownHere?.round ?? nextRound;

  const stageStyle = fluid
    ? undefined
    : { width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${scale})` };

  return (
    <div
      ref={root}
      data-testid="draw-root"
      data-fluid={fluid ? 'true' : 'false'}
      className={cn(
        'group/stage relative w-full bg-noche text-brand-foreground',
        fluid
          ? 'min-h-[calc(100svh-var(--env-banner-h))]'
          : 'flex h-[calc(100svh-var(--env-banner-h))] items-center justify-center overflow-hidden',
      )}
    >
      <div
        className="relative mx-auto"
        style={fluid ? undefined : { width: STAGE_WIDTH * scale, height: STAGE_HEIGHT * scale }}
      >
        <div
          data-testid="stage"
          data-fluid={fluid ? 'true' : 'false'}
          style={stageStyle}
          className={cn(
            'overflow-hidden bg-brand',
            fluid
              ? 'relative min-h-[calc(100svh-var(--env-banner-h))] w-full'
              : 'absolute top-0 left-0 origin-top-left',
          )}
        >
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <i className="absolute -top-[200px] left-[1380px] h-[900px] w-[520px] -skew-x-[24.5deg] bg-secondary opacity-30" />
            <i className="absolute top-[620px] -left-[260px] h-[700px] w-[420px] -skew-x-[24.5deg] bg-secondary opacity-30" />
          </div>

          <header className="relative z-2 flex h-[118px] items-center gap-9 border-b-8 border-brand-accent px-12 group-data-[fluid=true]/stage:h-auto group-data-[fluid=true]/stage:flex-wrap group-data-[fluid=true]/stage:gap-x-3.5 group-data-[fluid=true]/stage:gap-y-2.5 group-data-[fluid=true]/stage:border-b-4 group-data-[fluid=true]/stage:px-4 group-data-[fluid=true]/stage:py-3.5">
            <LogoUnoBadge size="sm" className="size-16 group-data-[fluid=true]/stage:size-11" />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-bold tracking-[0.32em] text-primary uppercase group-data-[fluid=true]/stage:text-[11px]">
                Gran sorteo
              </div>
              <h1 className="mt-1.5 truncate text-[40px] leading-tight font-black tracking-wide uppercase group-data-[fluid=true]/stage:text-xl">
                {data.sorteo.nombre}
              </h1>
            </div>
            <div className="flex gap-9 group-data-[fluid=true]/stage:basis-full group-data-[fluid=true]/stage:justify-between group-data-[fluid=true]/stage:gap-2.5">
              <Stat id="elegibles" label="Participantes" value={data.elegibles} />
              <Stat id="por-sortear" label="Premios por sortear" value={data.premiosPorSortear} />
              <Stat id="ganadores" label="Ganadores" value={data.ganadoresTotal} />
            </div>
          </header>

          <div
            data-testid="draw-body"
            data-winners={showWinners ? 'true' : 'false'}
            className={cn(
              'relative z-1 grid h-[calc(1080px-126px)] px-10 transition-[grid-template-columns] duration-700 ease-out motion-reduce:transition-none group-data-[fluid=true]/stage:flex',
              fiveByFive ? 'py-4' : 'py-5',
              showWinners ? 'grid-cols-[1fr_472px]' : 'grid-cols-[1fr_0px]',
              'group-data-[fluid=true]/stage:flex group-data-[fluid=true]/stage:h-auto group-data-[fluid=true]/stage:flex-col group-data-[fluid=true]/stage:gap-3.5 group-data-[fluid=true]/stage:p-3.5',
            )}
          >
            <main className="flex min-h-0 flex-col items-center group-data-[fluid=true]/stage:order-first">
              <div
                className={cn(
                  'text-center group-data-[fluid=true]/stage:mb-1.5 group-data-[fluid=true]/stage:h-auto',
                  fiveByFive ? 'h-[104px]' : 'h-[132px]',
                )}
              >
                <div
                  data-testid="current-block-state"
                  className="text-base font-bold tracking-[0.3em] text-primary uppercase group-data-[fluid=true]/stage:text-[11px]"
                >
                  Se sortea{blockMark ? ` · ${blockMark}` : ''}
                </div>
                <div
                  data-testid="current-block"
                  className={cn(
                    fiveByFive ? 'mt-0 group-data-[fluid=true]/stage:mt-2' : 'mt-2',
                    'leading-[1.05] font-black tracking-wide uppercase group-data-[fluid=true]/stage:text-3xl',
                    fiveByFive ? 'text-[40px]' : 'text-[60px]',
                  )}
                >
                  {selected ? `Bloque ${selected.numero}` : 'Sin bloques'}
                </div>
                <div
                  className={cn(
                    'mx-auto max-w-[900px] text-[19px] tracking-wider text-gris-uno group-data-[fluid=true]/stage:text-[13px]',
                    fiveByFive
                      ? 'mt-0 leading-tight group-data-[fluid=true]/stage:mt-2 group-data-[fluid=true]/stage:leading-normal'
                      : 'mt-2',
                  )}
                >
                  {selected &&
                    (drawn
                      ? 'Este bloque ya se sorteó'
                      : prizeCount > 0
                        ? `${blockSummary(selected)}${oneByOne ? ', uno por tirada' : ''}`
                        : '')}
                </div>
              </div>

              <div
                className={cn(
                  // El área de juego toma el alto que sobra (hasta 640 px): abajo caben el botón y sus ayudas.
                  'relative min-h-0 max-h-[640px] flex-1 group-data-[fluid=true]/stage:max-h-none group-data-[fluid=true]/stage:flex-none group-data-[fluid=true]/stage:w-full',
                  fiveByFive ? 'w-[1152px]' : 'w-[1000px]',
                )}
              >
                {fiveByFive ? (
                  <FiveByFiveStage
                    label={fiveRound ? `Tirada ${fiveRound.numero} de ${fiveRound.total}` : null}
                    rows={fiveRows}
                    count={fiveCount}
                    note={drawn ? 'Este bloque ya se sorteó' : 'Este bloque no tiene premios'}
                    reduced={reduced}
                  />
                ) : oneByOne ? (
                  <OneByOneStage
                    label={stageLabel}
                    prize={stagePrize}
                    count={reelsCount}
                    digits={reelsWinner ? ticketDigits(reelsWinner.boleto, reelsCount) : null}
                    stopped={reelsPhase ? stopped : reelsCount}
                    spinning={!!reelsPhase && !reduced && stopped < reelsCount}
                    revealed={
                      shownHere
                        ? {
                            nombre: shownHere.winner.nombre,
                            premio: shownHere.winner.premio.nombre,
                          }
                        : null
                    }
                    note={drawn ? 'Este bloque ya se sorteó' : 'Este bloque no tiene premios'}
                    reduced={reduced}
                  />
                ) : (
                  <Tombola
                    key={drumRun}
                    spinning={spinning}
                    exits={exits}
                    total={drumTotal}
                    reduced={reduced}
                  />
                )}
                {notice && (
                  <div
                    role="alert"
                    data-testid="draw-notice"
                    className="absolute inset-x-[60px] top-1/3 rounded-3xl border-4 border-primary bg-brand p-10 text-center shadow-2xl group-data-[fluid=true]/stage:inset-x-2 group-data-[fluid=true]/stage:p-4"
                  >
                    <p className="text-[44px] leading-tight font-black uppercase group-data-[fluid=true]/stage:text-xl">
                      {notice.title}
                    </p>
                    <p className="mt-3 text-[34px] leading-snug group-data-[fluid=true]/stage:text-base">
                      {notice.message}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-6 flex shrink-0 flex-col items-center gap-2 group-data-[fluid=true]/stage:mt-1.5 group-data-[fluid=true]/stage:gap-3 group-data-[fluid=true]/stage:sticky group-data-[fluid=true]/stage:bottom-2.5 group-data-[fluid=true]/stage:z-5 group-data-[fluid=true]/stage:w-full">
                {disabledReason && (
                  <p
                    role="status"
                    data-testid="draw-disabled-reason"
                    className="rounded-full bg-black/25 px-5 py-1 text-base text-primary group-data-[fluid=true]/stage:py-1.5 group-data-[fluid=true]/stage:text-sm"
                  >
                    {disabledReason}
                  </p>
                )}
                <div className="flex items-center justify-center group-data-[fluid=true]/stage:w-full">
                  <button
                    type="button"
                    data-testid="draw-button"
                    disabled={!canDraw}
                    onClick={(event) => {
                      event.currentTarget.blur();
                      requestDraw();
                    }}
                    className="h-[84px] rounded-full bg-primary px-14 text-[34px] font-black tracking-widest text-primary-foreground uppercase shadow-[0_10px_0_rgba(0,0,0,.28),0_18px_30px_rgba(0,0,0,.35)] outline-none focus-visible:ring-4 focus-visible:ring-ring active:translate-y-1.5 disabled:cursor-not-allowed disabled:opacity-60 disabled:grayscale group-data-[fluid=true]/stage:h-16 group-data-[fluid=true]/stage:w-full group-data-[fluid=true]/stage:px-0 group-data-[fluid=true]/stage:text-[22px]"
                  >
                    {buttonLabel}
                  </button>
                </div>
                {/* Las ayudas, debajo del botón y centradas (en el celular no se muestran). */}
                <div
                  data-testid="draw-hints"
                  className="flex items-center justify-center gap-[18px] text-gris-uno group-data-[fluid=true]/stage:hidden"
                >
                  <span>
                    <Kbd>Espacio</Kbd>
                  </span>
                  {selectable.length > 1 && (
                    <span className="text-lg">
                      <Kbd>↑</Kbd> <Kbd>↓</Kbd> ver bloques sorteados
                    </span>
                  )}
                </div>
              </div>
            </main>

            {/* La lista solo existe con ganadores revelados; su columna se abre con una transición. */}
            <div
              data-testid="winners-slot"
              className="min-h-0 overflow-hidden group-data-[fluid=true]/stage:overflow-visible"
            >
              {showWinners && (
                <div
                  className={cn(
                    'flex h-full w-[472px] min-h-0 flex-col pl-8 group-data-[fluid=true]/stage:w-full group-data-[fluid=true]/stage:pl-0 [&>aside]:flex-1',
                    !reduced && 'animate-in duration-700 fade-in slide-in-from-right-8',
                  )}
                >
                  <WinnersPanel title={winnersTitle} hint={winnersHint} winners={winners} />
                </div>
              )}
            </div>
          </div>

          {phase.kind === 'reveal' && (
            <RevealOverlay
              numero={phase.numero}
              winners={phase.winners}
              index={phase.index}
              reduced={reduced}
              onAdvance={() => step(1)}
            />
          )}
          <Confetti burst={burst} />
          {announceOpen && selected && (
            <BlockAnnounce
              numero={selected.numero}
              summary={blockSummary(selected)}
              reduced={reduced}
              onConfirm={confirmAnnounce}
              onCancel={() => setAnnouncing(null)}
            />
          )}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {phase.kind === 'tombola' || phase.kind === 'reels' || phase.kind === 'five'
          ? 'Sorteando el bloque'
          : ''}
      </p>
    </div>
  );
}

function Stat({ id, label, value }: { id: string; label: string; value: number }) {
  return (
    <div className="text-right group-data-[fluid=true]/stage:text-left">
      <b
        data-testid={`stat-${id}`}
        className="block text-[46px] leading-none font-black tabular-nums group-data-[fluid=true]/stage:text-2xl"
      >
        {formatNumber(value)}
      </b>
      <span className="text-sm tracking-[0.14em] text-gris-uno uppercase group-data-[fluid=true]/stage:text-[11px]">
        {label}
      </span>
    </div>
  );
}
