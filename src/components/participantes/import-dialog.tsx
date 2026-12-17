import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { buildTemplateCsv, buildWarningsCsv, downloadTextFile } from '@/lib/participants-file';
import { formatNumber } from '@/lib/format';
import { formatIdentidad } from '@/lib/identidad';
import { runParticipantImport } from '@/mutation/participants/participant-import';
import { participantKeys } from '@/queries/participants/participants.queries';
import {
  importButtonLabel,
  isImportBusy,
  phaseEventId,
  runningPercent,
  useParticipantImportStore,
  type ImportPhase,
} from '@/store/participant-import.store';
import type { Evento } from '@/types/events/events.type';

function StageProgress({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col gap-2" role="status">
      <Progress
        value={value ?? 100}
        aria-label={label}
        className={value === null ? 'animate-pulse' : undefined}
      />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

function ResultSummary({ phase }: { phase: Extract<ImportPhase, { kind: 'done' }> }) {
  const { importacion, warnings, message } = phase;
  const avisosOmitidos = importacion.avisosOmitidos;

  return (
    <div className="flex flex-col gap-4">
      <p className="font-bold">{message}</p>
      <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {[
          ['Agregados', importacion.agregados],
          ['Ya estaban en la lista', importacion.yaEnLista],
          ['Inválidas', importacion.invalidas],
          ['Repetidas', importacion.repetidas],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border bg-card p-3">
            <dd className="text-xl font-black text-brand">{formatNumber(Number(value))}</dd>
            <dt className="text-xs text-muted-foreground">{label}</dt>
          </div>
        ))}
      </dl>

      {warnings.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold">Avisos</p>
          <div className="max-h-56 overflow-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Fila</th>
                  <th className="px-3 py-2 font-medium">Identidad</th>
                  <th className="px-3 py-2 font-medium">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {warnings.map((warning) => (
                  <tr key={`${warning.fila}-${warning.motivo}`} className="border-t">
                    <td className="px-3 py-2">{warning.fila}</td>
                    <td className="px-3 py-2 break-all">{formatIdentidad(warning.identidad)}</td>
                    <td className="px-3 py-2">{warning.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {avisosOmitidos > 0 && (
            <p className="text-sm text-muted-foreground">y {formatNumber(avisosOmitidos)} más</p>
          )}
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => downloadTextFile('avisos-importacion.csv', buildWarningsCsv(warnings))}
          >
            <Download /> Descargar avisos (CSV)
          </Button>
        </div>
      )}
    </div>
  );
}

function PickFile({ phase, eventoId }: { phase: ImportPhase; eventoId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const failure = phase.kind === 'error' ? phase : null;
  const gone = phase.kind === 'gone' ? phase : null;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (file) void runParticipantImport(eventoId, file);
      }}
    >
      {(failure || gone) && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>{failure ? failure.title : 'Importación no disponible'}</AlertTitle>
          <AlertDescription>{failure ? failure.message : gone?.message}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor="import-file" className="text-sm font-medium">
          Archivo (.xlsx o .csv, hasta 10 MB)
        </label>
        {/* El input nativo queda oculto (sigue siendo accesible por teclado) para mostrar el texto en español. */}
        <input
          id="import-file"
          ref={inputRef}
          type="file"
          accept=".xlsx,.csv"
          tabIndex={-1}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className="sr-only"
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            aria-describedby="import-file-name"
          >
            Elegir archivo
          </Button>
          <span id="import-file-name" className="min-w-0 text-sm break-all text-muted-foreground">
            {file ? file.name : 'Ningún archivo elegido'}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          La primera fila son los encabezados: Nombre e Identidad.
        </p>
      </div>
      <Button
        type="button"
        variant="link"
        className="self-start px-0"
        onClick={() => downloadTextFile('plantilla-participantes.csv', buildTemplateCsv())}
      >
        <FileSpreadsheet /> Descargar plantilla
      </Button>
      <Button type="submit" disabled={!file}>
        Importar
      </Button>
    </form>
  );
}

/**
 * Importar la lista de un evento desde Excel o CSV. El diálogo se puede cerrar mientras importa: la
 * importación sigue en el servidor y el estado queda en `useParticipantImportStore`. El backend
 * procesa una a la vez: si la que está en curso es de otro evento, el diálogo lo dice y muestra su
 * barra.
 */
export function ImportDialog({
  open,
  onOpenChange,
  evento,
  eventos,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  evento: Evento;
  eventos: Evento[];
}) {
  const queryClient = useQueryClient();
  const phase = useParticipantImportStore((state) => state.phase);
  const reset = useParticipantImportStore((state) => state.reset);

  // Cerrar con el resultado a la vista equivale a "Listo": libera el diálogo y refresca la lista.
  const finish = () => {
    if (phase.kind === 'done' || phase.kind === 'failed' || phase.kind === 'gone') {
      const importedId = phaseEventId(phase) ?? evento.id;
      void queryClient.invalidateQueries({ queryKey: participantKeys.event(importedId) });
      reset();
    }
    onOpenChange(false);
  };

  const phaseEventoId = phaseEventId(phase);
  const other = phaseEventoId !== null && phaseEventoId !== evento.id;
  const otherName = other
    ? (eventos.find((item) => item.id === phaseEventoId)?.name ?? 'otro evento')
    : null;
  const unknownOther = phase.kind === 'running' && phase.eventoId === null;
  const otherLabel = otherName ?? (unknownOther ? 'otro evento' : null);

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : finish())}
      title={`Importar a ${evento.name}`}
      description="Subí una lista en Excel o CSV con las columnas Nombre e Identidad."
    >
      {(phase.kind === 'idle' || phase.kind === 'error' || phase.kind === 'gone') && (
        <PickFile phase={phase} eventoId={evento.id} />
      )}
      {phase.kind === 'reading' && <StageProgress label="Leyendo el archivo…" value={null} />}
      {phase.kind === 'uploading' && (
        <StageProgress label={`Subiendo… ${phase.percent} %`} value={phase.percent} />
      )}
      {phase.kind === 'running' && (
        <div className="flex flex-col gap-4">
          {otherLabel && (
            <Alert>
              <CircleAlert />
              <AlertTitle>Importación en curso</AlertTitle>
              <AlertDescription>
                Hay una importación en curso en {otherLabel}. Esperá a que termine.
              </AlertDescription>
            </Alert>
          )}
          <StageProgress
            label={
              phase.total > 0
                ? `Importando… ${formatNumber(phase.procesadas)} de ${formatNumber(phase.total)}`
                : 'Importando…'
            }
            value={runningPercent(phase)}
          />
          <p className="text-sm text-muted-foreground">
            Podés cerrar esta ventana: la importación sigue en el servidor.
          </p>
        </div>
      )}
      {phase.kind === 'done' && (
        <div className="flex flex-col gap-4">
          {otherName && (
            <p className="text-sm text-muted-foreground">
              Resultado de la importación en {otherName}.
            </p>
          )}
          <ResultSummary phase={phase} />
          <Button onClick={finish}>Listo</Button>
        </div>
      )}
      {phase.kind === 'failed' && (
        <div className="flex flex-col gap-4">
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{phase.title}</AlertTitle>
            <AlertDescription>{phase.message}</AlertDescription>
          </Alert>
          <Button onClick={finish}>Cerrar</Button>
        </div>
      )}
    </ResponsiveModal>
  );
}

/** Botón "Importar" del encabezado: muestra el avance mientras importa. */
export function ImportButton({ onClick }: { onClick: () => void }) {
  const phase = useParticipantImportStore((state) => state.phase);
  const busy = isImportBusy(phase);

  return (
    <Button variant="outline" onClick={onClick}>
      {busy ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}
      {importButtonLabel(phase)}
    </Button>
  );
}
