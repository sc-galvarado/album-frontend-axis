/** Aviso a la persona: el evento finalizó y ya no se suben fotos. */
export function EventFinalizedNotice() {
  return (
    <p
      role="status"
      data-testid="event-finalized-notice"
      className="rounded-lg border bg-muted px-4 py-3 text-sm font-medium text-foreground"
    >
      El evento finalizó: ya no se pueden subir fotos.
    </p>
  );
}
