import { CircleAlert, FileSpreadsheet, Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { getApiErrorInfo } from '@/features/axios/helpers/api-error.helper';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatNumber, pluralize } from '@/lib/format';
import { previewPrizes, readPrizesFile, tooManySlotsMessage } from '@/lib/prizes-file';
import { IMPORT_PRIZES_MAX_SLOTS } from '@/schemas/raffles/raffles.schema';
import { SheetFileError } from '@/lib/sheet-file';
import { useImportPrizesMutation } from '@/mutation/raffles/raffles.mutation';
import { importPrizeErrorsDataSchema } from '@/schemas/raffles/raffles.schema';
import type { ImportarPremiosBody, ImportarPremiosError } from '@/types/raffles/raffles.type';

const TITLE = 'Importar premios desde Excel';
const DESCRIPTION =
  'Carga inicial de un sorteo sin premios: cada hoja del Excel es un bloque, con las columnas Cantidad y Descripción.';

/** El ejemplo del formato: lo que tiene que haber en cada hoja. */
function FormatExample() {
  return (
    <figure className="flex flex-col gap-1.5">
      <figcaption className="text-xs font-bold tracking-widest text-muted-foreground uppercase">
        Ejemplo de una hoja
      </figcaption>
      <table className="w-full max-w-xs border text-left text-sm" aria-label="Ejemplo de una hoja">
        <thead className="bg-muted">
          <tr>
            <th className="border px-3 py-1.5 font-bold">Cantidad</th>
            <th className="border px-3 py-1.5 font-bold">Descripción</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border px-3 py-1.5 tabular-nums">3</td>
            <td className="border px-3 py-1.5">Termo UNO</td>
          </tr>
          <tr>
            <td className="border px-3 py-1.5 tabular-nums">1</td>
            <td className="border px-3 py-1.5">Smart TV</td>
          </tr>
        </tbody>
      </table>
    </figure>
  );
}

/** "Hoja Bloque 3, fila 7: La cantidad tiene que ser…": una línea por error del archivo. */
function ErrorList({
  errores,
  total,
}: {
  errores: ImportarPremiosError[];
  total: number | undefined;
}) {
  const more = (total ?? errores.length) - errores.length;
  return (
    <Alert variant="destructive" data-testid="import-prizes-errors">
      <CircleAlert />
      <AlertTitle>Revisá el archivo</AlertTitle>
      <AlertDescription className="gap-2">
        <p>No se importó nada. Corregí estas filas y volvé a elegir el archivo.</p>
        <ul className="max-h-56 w-full list-disc overflow-auto pl-5 text-sm">
          {errores.map((error, index) => (
            <li key={`${error.hoja}-${error.fila}-${error.campo}-${index}`}>
              Hoja <b>{error.hoja}</b>, fila {error.fila}: {error.mensaje}
            </li>
          ))}
        </ul>
        {more > 0 && <p className="text-sm">y {formatNumber(more)} más.</p>}
      </AlertDescription>
    </Alert>
  );
}

function Body({ raffleId, onClose }: { raffleId: string; onClose: () => void }) {
  const importPrizes = useImportPrizesMutation(raffleId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [body, setBody] = useState<ImportarPremiosBody | null>(null);
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    title: string;
    message: string;
    errores: ImportarPremiosError[];
    total: number | undefined;
  } | null>(null);

  const pick = async (file: File | null) => {
    setFailure(null);
    setFileError(null);
    setBody(null);
    setFileName(file?.name ?? null);
    if (!file) return;
    setReading(true);
    try {
      setBody(await readPrizesFile(file));
    } catch (error) {
      setFileError(error instanceof SheetFileError ? error.message : 'No pudimos leer el archivo.');
    } finally {
      setReading(false);
    }
  };

  const preview = body ? previewPrizes(body) : null;
  const tooMany = preview !== null && preview.premios > IMPORT_PRIZES_MAX_SLOTS;

  const submit = () => {
    if (!body || importPrizes.isPending) return;
    setFailure(null);
    importPrizes.mutate(body, {
      onSuccess: ({ message, title, warnings }) => {
        toast.success(title, {
          description: [message, ...warnings.map((warning) => String(warning))].join(' '),
        });
        onClose();
      },
      onError: (error) => {
        const info = getApiErrorInfo(error);
        const data = importPrizeErrorsDataSchema.safeParse(info.data);
        if (info.status === 400 && data.success) {
          setFailure({
            title: info.title,
            message: info.message,
            errores: data.data.errores,
            total: data.data.totalErrores,
          });
        } else if (info.status === 400) {
          setFailure({ title: info.title, message: info.message, errores: [], total: undefined });
        } else {
          // El 409 ("ya tiene premios", "cerrado") y el resto: el toast de siempre y se cierra.
          toast.error(info.title, { description: info.message });
          onClose();
        }
      },
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 md:px-0">
        <p className="text-sm text-muted-foreground">
          Cada hoja es un bloque, con las columnas <b>Cantidad</b> y <b>Descripción</b>. Los bloques
          entran en modo Completo y después los reconfigurás en el panel.
        </p>
        <FormatExample />

        <div className="flex flex-col gap-2">
          <label htmlFor="import-prizes-file" className="text-sm font-medium">
            Archivo (.xlsx, hasta 10 MB)
          </label>
          {/* El input nativo queda oculto (sigue siendo accesible por teclado) para mostrar el texto en español. */}
          <input
            id="import-prizes-file"
            ref={inputRef}
            type="file"
            accept=".xlsx"
            tabIndex={-1}
            onChange={(event) => void pick(event.target.files?.[0] ?? null)}
            className="sr-only"
            data-testid="import-prizes-input"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => inputRef.current?.click()}
              aria-describedby="import-prizes-file-name"
            >
              <FileSpreadsheet /> Elegir archivo
            </Button>
            <span
              id="import-prizes-file-name"
              className="min-w-0 text-sm break-all text-muted-foreground"
            >
              {fileName ?? 'Ningún archivo elegido'}
            </span>
          </div>
        </div>

        {reading && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Leyendo el archivo…
          </p>
        )}

        {fileError && (
          <Alert variant="destructive" data-testid="import-prizes-file-error">
            <CircleAlert />
            <AlertTitle>No se puede importar este archivo</AlertTitle>
            <AlertDescription>{fileError}</AlertDescription>
          </Alert>
        )}

        {tooMany && preview && (
          <Alert variant="destructive" data-testid="import-prizes-file-error">
            <CircleAlert />
            <AlertTitle>No se puede importar este archivo</AlertTitle>
            <AlertDescription>{tooManySlotsMessage(preview.premios)}</AlertDescription>
          </Alert>
        )}

        {preview && (
          <section
            data-testid="import-prizes-preview"
            aria-label="Vista previa"
            className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3"
          >
            <p className="font-bold" data-testid="import-prizes-summary">
              {pluralize(preview.hojas.length, 'hoja', 'hojas')} →{' '}
              {pluralize(preview.hojas.length, 'bloque', 'bloques')},{' '}
              {pluralize(preview.premios, 'premio', 'premios')}
            </p>
            <ul className="flex max-h-48 flex-col divide-y overflow-auto rounded-md border bg-background text-sm">
              {preview.hojas.map((hoja, index) => (
                <li
                  key={`${hoja.nombre}-${index}`}
                  data-testid="import-prizes-sheet"
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="min-w-0 truncate font-medium">{hoja.nombre}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {pluralize(hoja.unidades, 'unidad', 'unidades')}
                  </span>
                </li>
              ))}
            </ul>
            {preview.salteadas.length > 0 && (
              <p className="text-sm text-muted-foreground" data-testid="import-prizes-skipped">
                Se saltea{preview.salteadas.length === 1 ? '' : 'n'} sin filas con datos:{' '}
                {preview.salteadas.join(', ')}.
              </p>
            )}
          </section>
        )}

        {failure &&
          (failure.errores.length > 0 ? (
            <ErrorList errores={failure.errores} total={failure.total} />
          ) : (
            <Alert variant="destructive" data-testid="import-prizes-errors">
              <CircleAlert />
              <AlertTitle>{failure.title}</AlertTitle>
              <AlertDescription>{failure.message}</AlertDescription>
            </Alert>
          ))}
      </div>

      <DialogFooter className="shrink-0 flex-row gap-2 border-t p-4 md:border-0 md:p-0">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="flex-1 md:flex-none"
          onClick={onClose}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          size="lg"
          className="flex-1 md:flex-none"
          disabled={!body || preview?.hojas.length === 0 || tooMany || importPrizes.isPending}
          onClick={submit}
        >
          {importPrizes.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Importar
        </Button>
      </DialogFooter>
    </div>
  );
}

/**
 * "Importar premios desde Excel": la carga inicial de un sorteo sin premios. Explica el formato con
 * un ejemplo, lee el `.xlsx` en el navegador (todas las hojas), muestra "N hojas → N bloques, M
 * premios" y manda las filas crudas. Pantalla completa en el celular y Dialog en escritorio.
 */
export function ImportPrizesDialog({
  raffleId,
  open,
  onOpenChange,
}: {
  raffleId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const isMobile = useIsMobile();
  const body = <Body raffleId={raffleId} onClose={() => onOpenChange(false)} />;

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          className="h-svh max-h-svh gap-3 rounded-none"
          data-testid="import-prizes-dialog"
        >
          <SheetHeader>
            <SheetTitle>{TITLE}</SheetTitle>
            <SheetDescription className="sr-only">{DESCRIPTION}</SheetDescription>
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] sm:max-w-xl" data-testid="import-prizes-dialog">
        <DialogHeader>
          <DialogTitle>{TITLE}</DialogTitle>
          <DialogDescription className="sr-only">{DESCRIPTION}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
