const APP_NAME = 'Álbum Axis';

/** Título del documento para el `head` de cada ruta. */
export function pageTitle(title: string): { meta: Array<{ title: string }> } {
  return { meta: [{ title: `${title} · ${APP_NAME}` }] };
}
