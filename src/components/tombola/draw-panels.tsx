import type { Ganador } from '@/types/raffles/raffles.type';

/**
 * Los ganadores (derecha): el nombre y el premio de cada uno, sin número de boleto. La pantalla solo
 * le pasa los que ya se revelaron, en el orden de la revelación.
 */
export function WinnersPanel({
  title,
  hint,
  winners,
}: {
  title: string;
  hint: string;
  winners: Ganador[];
}) {
  return (
    <aside className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-white/6 p-6 group-data-[fluid=true]/stage:p-3.5">
      <h2 className="text-[22px] font-black tracking-wider uppercase group-data-[fluid=true]/stage:text-base">
        {title}
      </h2>
      <div className="mt-1.5 mb-4 text-sm tracking-wider text-gris-uno group-data-[fluid=true]/stage:mb-2.5 group-data-[fluid=true]/stage:text-xs">
        {hint}
      </div>
      <ul
        aria-label="Ganadores"
        data-testid="winners"
        className="flex min-h-0 flex-col gap-2 overflow-auto"
      >
        {winners.map((winner) => (
          <li
            key={winner.orden}
            data-testid="winner-row"
            className="grid animate-in grid-cols-1 items-center gap-y-0.5 rounded-xl bg-white/7 px-3 py-2 duration-500 zoom-in-90 group-data-[fluid=true]/stage:px-2.5 group-data-[fluid=true]/stage:py-1.5"
          >
            <span
              data-testid="winner-name"
              className="truncate text-xl font-bold group-data-[fluid=true]/stage:text-base"
            >
              {winner.nombre}
            </span>
            <span className="text-sm text-primary">{winner.premio.nombre}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
