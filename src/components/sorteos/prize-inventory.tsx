import {
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Gift,
  LoaderCircle,
  ImageOff,
  ImagePlus,
  MoreVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';

import { ImportPrizesDialog } from '@/components/sorteos/import-prizes-dialog';
import {
  DeletePrizeDialog,
  EditPrizeDialog,
  PrizePhotoDialog,
} from '@/components/sorteos/prize-dialogs';
import { PrizeForm } from '@/components/sorteos/prize-forms';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toastApiError } from '@/features/tanstack-query/query-client';
import { formatNumber } from '@/lib/format';
import {
  useCreatePrizeMutation,
  useDeletePrizePhotoMutation,
  useReorderPrizesMutation,
  useUploadPrizePhotoMutation,
} from '@/mutation/raffles/raffles.mutation';
import type { Premio } from '@/types/raffles/raffles.type';

const ITEM = 'min-h-11 text-base md:min-h-8 md:text-sm';

function Stat({
  label,
  value,
  testId,
  highlight = false,
}: {
  label: string;
  value: number;
  testId: string;
  highlight?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        data-testid={testId}
        className={highlight && value > 0 ? 'font-bold text-brand' : 'font-bold text-foreground'}
      >
        {formatNumber(value)}
      </dd>
    </div>
  );
}

function Thumb({ premio, uploading }: { premio: Premio; uploading: boolean }) {
  return (
    <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
      {uploading ? (
        <LoaderCircle className="size-5 animate-spin text-muted-foreground" aria-hidden />
      ) : premio.fotoUrl ? (
        <img
          src={premio.fotoUrl}
          alt={`Foto de ${premio.nombre}`}
          width={56}
          height={56}
          className="size-full object-cover"
        />
      ) : (
        <Gift className="size-5 text-muted-foreground" aria-hidden />
      )}
    </div>
  );
}

/**
 * La tarjeta "Inventario de premios": una fila por premio (en el celular, una tarjeta), con ▲▼ para
 * reordenar (optimista, sin arrastrar), un menú ⋮ y, al pie, el formulario para agregar. En solo
 * lectura (sorteo cerrado) no hay acciones ni formulario.
 */
export function PrizeInventory({
  raffleId,
  premios,
  readOnly,
}: {
  raffleId: string;
  premios: Premio[];
  readOnly: boolean;
}) {
  const create = useCreatePrizeMutation(raffleId);
  const reorder = useReorderPrizesMutation(raffleId);
  const removePhoto = useDeletePrizePhotoMutation(raffleId);
  const upload = useUploadPrizePhotoMutation(raffleId);
  const uploadingId = upload.isPending ? upload.variables.id : null;

  const [editing, setEditing] = useState<Premio | null>(null);
  const [deleting, setDeleting] = useState<Premio | null>(null);
  const [photoOf, setPhotoOf] = useState<Premio | null>(null);
  const [importing, setImporting] = useState(false);

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= premios.length) return;
    const ids = premios.map((premio) => premio.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(target, 0, moved);
    reorder.mutate(ids, { onError: toastApiError });
  };

  return (
    <Card className="gap-4 py-5" data-testid="prize-inventory">
      <CardHeader className="px-5">
        <CardTitle>Inventario de premios</CardTitle>
        <p className="text-sm text-muted-foreground">
          El orden define cómo se reparten (▲▼ para reordenar)
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-5">
        {premios.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            <p>
              {readOnly
                ? 'Este sorteo no tiene premios.'
                : 'Todavía no hay premios. Agregá el primero abajo o cargalos todos desde un Excel.'}
            </p>
            {!readOnly && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 border-brand text-brand"
                data-testid="import-prizes-button"
                onClick={() => setImporting(true)}
              >
                <FileSpreadsheet /> Importar premios desde Excel
              </Button>
            )}
          </div>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border" aria-label="Premios">
            {premios.map((premio, index) => (
              <li
                key={premio.id}
                data-testid="prize-row"
                data-prize-id={premio.id}
                className="flex flex-wrap items-center gap-3 p-3 md:flex-nowrap"
              >
                <Thumb premio={premio} uploading={uploadingId === premio.id} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-bold break-words">{premio.nombre}</p>
                  <p className="text-sm text-muted-foreground">
                    {uploadingId === premio.id && (
                      <span
                        data-testid="prize-uploading"
                        className="mr-2 font-medium text-foreground"
                      >
                        Subiendo foto…
                      </span>
                    )}
                  </p>
                  <dl className="mt-1 flex gap-5 text-sm">
                    <Stat label="Total" testId="prize-total" value={premio.cantidad} />
                    <Stat label="En bloques" testId="prize-en-bloques" value={premio.enBloques} />
                    <Stat label="Libres" testId="prize-libres" value={premio.libres} highlight />
                  </dl>
                </div>
                {!readOnly && (
                  <div className="ml-auto flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-11"
                      aria-label={`Subir ${premio.nombre}`}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ChevronUp />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-11"
                      aria-label={`Bajar ${premio.nombre}`}
                      disabled={index === premios.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ChevronDown />
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          aria-label={`Más acciones de ${premio.nombre}`}
                        >
                          <MoreVertical />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-44">
                        <DropdownMenuItem className={ITEM} onSelect={() => setEditing(premio)}>
                          <Pencil /> Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem className={ITEM} onSelect={() => setPhotoOf(premio)}>
                          <ImagePlus /> Cambiar foto
                        </DropdownMenuItem>
                        {premio.fotoUrl && (
                          <DropdownMenuItem
                            className={ITEM}
                            onSelect={() =>
                              removePhoto.mutate(premio.id, {
                                onError: toastApiError,
                              })
                            }
                          >
                            <ImageOff /> Quitar foto
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          className={ITEM}
                          onSelect={() => setDeleting(premio)}
                        >
                          <Trash2 /> Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {!readOnly && (
          <div className="border-t pt-4">
            <h3 className="mb-3 text-sm font-bold">Agregar premio</h3>
            <PrizeForm
              compact
              submitLabel="Agregar premio"
              onSubmit={(body) => create.mutateAsync(body)}
              onError={toastApiError}
            />
          </div>
        )}
      </CardContent>

      <ImportPrizesDialog raffleId={raffleId} open={importing} onOpenChange={setImporting} />
      <EditPrizeDialog raffleId={raffleId} premio={editing} onClose={() => setEditing(null)} />
      <DeletePrizeDialog raffleId={raffleId} premio={deleting} onClose={() => setDeleting(null)} />
      <PrizePhotoDialog
        premio={photoOf}
        onConfirm={(premio, file) => {
          setPhotoOf(null);
          upload.mutate({ id: premio.id, file }, { onError: toastApiError });
        }}
        onClose={() => setPhotoOf(null)}
      />
    </Card>
  );
}
