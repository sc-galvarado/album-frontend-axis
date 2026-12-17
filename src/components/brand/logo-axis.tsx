import { cn } from '@/lib/utils';

/** Tamaño del logo oficial (900 × 315, horizontal). */
const LOGO_WIDTH = 900;
const LOGO_HEIGHT = 315;

/**
 * El logo oficial de Axis (la X con AXIS / URBANA / HONDURAS, negro sobre blanco). Es la imagen
 * oficial (`public/images/brand/logo-axis.jpg`): no se redibuja ni se recolorea, y va siempre
 * sobre blanco (`bg-blanco`, el token `--axis-blanco`).
 * - `size="sm"`: en un recuadro blanco redondeado, con el logo de 30 px de alto (cabeceras,
 *   detalle de foto y presentación).
 * - `size="lg"`: el logo grande, sin recuadro, para las tarjetas blancas (registro, listado de
 *   `/`, pantallas de entrada y login del admin).
 * - `size="fill"`: llena todo el ancho del contenedor (blanco de lado a lado, sin esquinas) con
 *   un margen chico y parejo, sin deformarse ni recortarse: la cabecera del sidebar del admin.
 */
export function LogoAxis({
  className,
  size = 'lg',
}: {
  className?: string;
  size?: 'sm' | 'lg' | 'fill';
}) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center bg-blanco',
        size === 'sm' && 'rounded-lg px-2 py-1.5',
        size === 'lg' && 'mx-auto w-fit',
        size === 'fill' && 'w-full p-4',
        className,
      )}
    >
      <img
        src="/images/brand/logo-axis.jpg"
        alt="Axis Urbana Honduras"
        width={LOGO_WIDTH}
        height={LOGO_HEIGHT}
        className={cn(
          'block',
          size === 'sm' && 'h-7.5 w-auto max-w-none',
          size === 'lg' && 'h-12 w-auto max-w-none sm:h-14',
          size === 'fill' && 'h-auto w-full object-contain',
        )}
      />
    </div>
  );
}
