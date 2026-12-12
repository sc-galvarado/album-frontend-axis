import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { toast } from 'sonner';
import { afterAll, afterEach, beforeAll } from 'vitest';

import { closeAllAlbumStreams } from '@/features/album/album-stream';
import { FakeIntersectionObserver } from '@/test/intersection-observer';
import { useAlbumLiveStore } from '@/store/album-live.store';
import { resetAuthMock } from '@/mocks/handlers/auth.handlers';
import { resetEventParticipantsMock } from '@/mocks/handlers/event-participants.handlers';
import { resetEventsMock } from '@/mocks/handlers/events.handlers';
import { resetPhotosMock } from '@/mocks/handlers/photos.handlers';
import { resetRafflesMock } from '@/mocks/handlers/raffles.handlers';
import { resetParticipantsMock } from '@/mocks/handlers/participants.handlers';
import { server } from '@/mocks/node';
import { uploadRunner } from '@/features/uploads/upload-runner';
import { useAuthStore } from '@/store/auth.store';
import { useParticipantImportStore } from '@/store/participant-import.store';
import { useModalUnauthorizedStore } from '@/store/modal-unauthorized.store';
import { useParticipantStore } from '@/store/participant.store';

// Cada pantalla carga su ruta con import() dinámico (code splitting): la primera vez transforma
// el módulo y, con la máquina ocupada, supera el 1 s por defecto (y los 3 s con la máquina cargada) de `findBy*`/`waitFor`.
configure({ asyncUtilTimeout: 8000 });

// jsdom no implementa scrollTo (lo llama la restauración del scroll del router).
window.scrollTo = () => {};

// jsdom no implementa createObjectURL (el QR del evento se muestra con él).
if (!URL.createObjectURL) {
  URL.createObjectURL = () => 'blob:mock-qr';
  URL.revokeObjectURL = () => {};
}

// jsdom no implementa la captura de puntero (Sonner la usa al tocar un aviso).
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;

// jsdom no implementa matchMedia (lo usa el Sidebar para detectar móvil): se simula escritorio.
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

// jsdom no implementa el canvas (la tómbola y el confeti de la pantalla de sorteo): `getContext`
// devuelve `null` y esos componentes no dibujan nada.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

// jsdom no decodifica imágenes (ni `createImageBitmap` ni `OffscreenCanvas`): se simulan, con una
// foto de 800 x 600 que se "dibuja" a cualquier tamaño (el achicado real se prueba con un códec
// falso en lib/image-prepare.test.ts).
globalThis.createImageBitmap = () =>
  Promise.resolve({ width: 800, height: 600, close: () => {} } as ImageBitmap);
class FakeOffscreenCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    return { fillStyle: '', fillRect: () => {}, drawImage: () => {} };
  }
  convertToBlob() {
    return Promise.resolve(new Blob(['jpeg'], { type: 'image/jpeg' }));
  }
}
globalThis.OffscreenCanvas = FakeOffscreenCanvas as unknown as typeof OffscreenCanvas;

// jsdom no implementa IntersectionObserver (el scroll infinito del álbum): se simula y la prueba
// decide cuándo "aparece" el final de la grilla (`FakeIntersectionObserver.intersectAll()`).
globalThis.IntersectionObserver =
  FakeIntersectionObserver as unknown as typeof IntersectionObserver;

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  // Sonner repite los avisos activos a cada `Toaster` nuevo: sin esto pasan de una prueba a la otra.
  toast.dismiss();
  server.resetHandlers();
  resetAuthMock();
  resetParticipantsMock();
  resetEventParticipantsMock();
  resetEventsMock();
  resetPhotosMock();
  resetRafflesMock();
  uploadRunner.reset();
  closeAllAlbumStreams();
  useAlbumLiveStore.setState({
    atTop: true,
    pendingBySlug: {},
    statusBySlug: {},
    goneIds: [],
    fromAlbum: false,
  });
  useParticipantImportStore.getState().reset();
  useAuthStore.setState({ admin: null });
  useModalUnauthorizedStore.setState({ isOpen: false });
  useParticipantStore.setState({ token: null, participante: null });
  localStorage.clear();
  sessionStorage.clear();
});
afterAll(() => server.close());
