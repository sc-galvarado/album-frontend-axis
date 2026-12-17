import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import {
  addManyParticipantsMock,
  MOCK_EVENT_ID,
  MOCK_OTHER_EVENT_ID,
  setEventParticipantsMock,
  setRunningImportMock,
} from '@/mocks/handlers/event-participants.handlers';
import { setEventsMock } from '@/mocks/handlers/events.handlers';
import { server } from '@/mocks/node';
import { useParticipantImportStore } from '@/store/participant-import.store';
import { FakeEventSource } from '@/test/event-source';
import { renderApp } from '@/test/render-app';
import type { Evento } from '@/types/events/events.type';

const PATH = '/admin/participantes';
const EVENT_PATH = `${PATH}?evento=${MOCK_EVENT_ID}`;
const ATTENDANCE_URL = '/api/eventos/:eventoId/participantes/:participanteId/asistencia';

/** Hoy en estas pruebas: los eventos de los mocks (20 dic y 4 oct) quedan como próximo y anterior. */
const TODAY = new Date(2026, 11, 9, 12, 0);

async function openPage(path = EVENT_PATH) {
  const result = renderApp(path);
  // La primera carga de la ruta (code splitting) puede tardar con la máquina ocupada.
  await screen.findByRole('heading', { level: 1, name: 'Participantes' }, { timeout: 8000 });
  return result;
}

async function openList(path = EVENT_PATH) {
  const result = await openPage(path);
  await screen.findByText('Ana Torres');
  return result;
}

function rowOf(name: string) {
  return within(screen.getByRole('table')).getByText(name).closest('tr') as HTMLElement;
}

function bodyNames() {
  return within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[1]?.textContent);
}

function eventFixture(id: string, name: string, eventDate: string): Evento {
  const slug = name.toLowerCase().replaceAll(' ', '-');
  return {
    id,
    name,
    description: null,
    eventDate,
    slug,
    url: `http://localhost:5173/evento/${slug}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    finalizadoEn: null,
  };
}

type User = ReturnType<typeof userEvent.setup>;

describe('/admin/participantes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    setMockSession(true);
    FakeEventSource.install();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('evento', () => {
    it('sin `evento` elige el próximo más cercano y reemplaza la URL', async () => {
      const { router } = await openPage(PATH);
      expect(await screen.findByText('Ana Torres')).toBeInTheDocument();
      expect(router.state.location.search).toMatchObject({ evento: MOCK_EVENT_ID });
      expect(screen.getByLabelText('Evento')).toHaveValue(MOCK_EVENT_ID);
      // Eyebrow con el nombre del evento y su fecha.
      expect(
        screen.getByText('Fiesta de fin de año · 20 de diciembre de 2026'),
      ).toBeInTheDocument();
      // `replace`: no suma historial.
      expect(router.history.canGoBack()).toBe(false);
    });

    it('sin próximos elige el anterior más reciente', async () => {
      setEventsMock([
        eventFixture('00000000-0000-4000-8000-0000000000a1', 'Viejo', '2026-01-10'),
        eventFixture(MOCK_OTHER_EVENT_ID, 'Reciente', '2026-11-30'),
      ]);
      const { router } = await openPage(PATH);
      await screen.findByText('José Ramírez');
      expect(router.state.location.search).toMatchObject({ evento: MOCK_OTHER_EVENT_ID });
    });

    it('con un `evento` que no existe avisa y elige el próximo más cercano', async () => {
      const { router } = await openPage(`${PATH}?evento=00000000-0000-4000-8000-0000000000ff`);
      expect(await screen.findByText('Ese evento ya no existe.')).toBeInTheDocument();
      expect(await screen.findByText('Ana Torres')).toBeInTheDocument();
      expect(router.state.location.search).toMatchObject({ evento: MOCK_EVENT_ID });
    });

    it('sin eventos muestra el vacío con un botón a Eventos', async () => {
      setEventsMock([]);
      await openPage(PATH);
      expect(
        await screen.findByText('Todavía no hay eventos. Creá uno en Eventos para armar su lista.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Ir a Eventos' })).toHaveAttribute(
        'href',
        '/admin/eventos',
      );
    });

    it('el selector lista los próximos primero y cambiarlo reinicia buscar, estado y página', async () => {
      const { router } = await openPage(`${EVENT_PATH}&buscar=ana&estado=invitados&pagina=1`);
      await screen.findByText('Ana Torres');
      const picker = screen.getByLabelText('Evento');
      const options = within(picker).getAllByRole('option');
      expect(options.map((option) => option.textContent)).toEqual([
        'Fiesta de fin de año · 20 dic 2026',
        'Día de la familia UNO · 4 oct 2026',
      ]);
      expect(within(picker).getByRole('group', { name: 'Próximos' })).toBeInTheDocument();
      expect(within(picker).getByRole('group', { name: 'Anteriores' })).toBeInTheDocument();

      const user = userEvent.setup();
      await user.selectOptions(picker, MOCK_OTHER_EVENT_ID);
      expect(await screen.findByText('José Ramírez')).toBeInTheDocument();
      expect(screen.queryByText('Beto Mejía')).not.toBeInTheDocument();
      expect(router.state.location.search).toEqual({ evento: MOCK_OTHER_EVENT_ID });
      expect(screen.getByLabelText('Buscar por nombre, identidad o boleto')).toHaveValue('');
      expect(screen.getByRole('radio', { name: 'Todos' })).toHaveAttribute('data-state', 'on');
    });
  });

  describe('lista', () => {
    it('muestra la tabla por boleto, con asistencia y sorteo de cada participante', async () => {
      await openList();
      const headers = within(screen.getByRole('table'))
        .getAllByRole('columnheader')
        .map((header) => header.textContent);
      expect(headers).toEqual([
        'Boleto',
        'Nombre',
        'Identidad',
        'Asistencia',
        'Sorteo',
        'Acciones',
      ]);
      expect(bodyNames()).toEqual([
        'Ana Torres',
        'Beto Mejía',
        'Carla Ramos',
        'Diego Paz',
        'Elena Cruz',
      ]);

      const ana = rowOf('Ana Torres');
      expect(within(ana).getByText('#001')).toHaveClass('tabular-nums', 'font-black');
      expect(within(ana).getByText('0801-1990-01234')).toHaveClass('tabular-nums');
      expect(
        within(ana).getByRole('button', { name: 'Marcar presente a Ana Torres' }),
      ).toBeInTheDocument();
      expect(
        within(ana).getByRole('switch', { name: 'Excluir a Ana Torres del sorteo' }),
      ).toBeChecked();
      expect(within(ana).getByText('Participa en los sorteos')).toBeInTheDocument();

      // Presente con hora, y por QR.
      expect(
        within(rowOf('Beto Mejía')).getByText(/^Presente · \d{1,2}:\d{2}/),
      ).toBeInTheDocument();
      expect(within(rowOf('Beto Mejía')).queryByText(/por QR/)).not.toBeInTheDocument();
      expect(within(rowOf('Carla Ramos')).getByText(/por QR/)).toBeInTheDocument();
      expect(
        within(rowOf('Carla Ramos')).getByRole('button', {
          name: 'Deshacer presente de Carla Ramos',
        }),
      ).toBeInTheDocument();

      // Excluido: el motivo debajo y el switch apagado.
      const diego = rowOf('Diego Paz');
      expect(within(diego).getByText('Excluido')).toBeInTheDocument();
      expect(within(diego).getByText(/Organizador del evento · /)).toBeInTheDocument();
      expect(
        within(diego).getByRole('switch', { name: 'Incluir a Diego Paz en el sorteo' }),
      ).not.toBeChecked();
    });

    it('el resumen dice cuántos llegaron, con la barra y los números chicos', async () => {
      await openList();
      const resumen = screen.getByLabelText('Resumen de asistencia');
      expect(within(resumen).getByText('2 de 5 llegaron')).toBeInTheDocument();
      const bar = within(resumen).getByRole('progressbar', { name: 'Asistencia' });
      expect(bar).toHaveAttribute('aria-valuenow', '2');
      expect(bar).toHaveAttribute('aria-valuemax', '5');
      expect(within(resumen).getByText('Invitados').previousElementSibling).toHaveTextContent('3');
      expect(within(resumen).getByText('Presentes').previousElementSibling).toHaveTextContent('2');
      expect(within(resumen).getByText('Excluidos').previousElementSibling).toHaveTextContent('1');
    });

    it('sin participantes el resumen y la lista lo dicen', async () => {
      setEventParticipantsMock(MOCK_EVENT_ID, []);
      await openPage();
      expect(
        await screen.findByText(
          'Todavía nadie en la lista. Agregá participantes o importá una lista.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Resumen de asistencia')).toHaveTextContent(
        'Todavía nadie en la lista.',
      );
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('el filtro elegido se ve seleccionado en azul UNO', async () => {
      await openList();
      const group = screen.getByLabelText('Filtrar por estado');
      const todos = within(group).getByRole('radio', { name: 'Todos' });
      expect(todos).toHaveAttribute('data-state', 'on');
      expect(todos).toHaveClass('data-[state=on]:bg-brand');
      expect(within(group).getByRole('radio', { name: 'Invitados' })).toHaveAttribute(
        'data-state',
        'off',
      );
    });

    it.each([
      ['Invitados', 'invitados', ['Ana Torres', 'Diego Paz', 'Elena Cruz']],
      ['Presentes', 'presentes', ['Beto Mejía', 'Carla Ramos']],
      ['Excluidos', 'excluidos', ['Diego Paz']],
    ])('el filtro %s lista a quien corresponde y queda en la URL', async (label, estado, names) => {
      const { router } = await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('radio', { name: label }));
      await waitFor(() => expect(router.state.location.search).toMatchObject({ estado }));
      await waitFor(() => expect(bodyNames()).toEqual(names));
    });

    it('un filtro sin resultados dice que nadie coincide', async () => {
      await openPage(`${EVENT_PATH}&buscar=zzzz`);
      expect(await screen.findByText('Nadie coincide con la búsqueda.')).toBeInTheDocument();
    });

    it('buscar un boleto exacto deja ese resultado primero', async () => {
      await openPage(`${EVENT_PATH}&buscar=3`);
      await screen.findByText('Carla Ramos');
      // El `3` también está en la identidad de Ana: el boleto #003 va primero.
      expect(bodyNames()[0]).toBe('Carla Ramos');
      expect(screen.getByLabelText('Buscar por nombre, identidad o boleto')).toHaveValue('3');
    });

    it('la búsqueda ignora tildes', async () => {
      const { router } = await openPage(`${EVENT_PATH}&buscar=mejia`);
      expect(await screen.findByText('Beto Mejía')).toBeInTheDocument();
      expect(screen.queryByText('Ana Torres')).not.toBeInTheDocument();
      expect(router.state.location.search).toMatchObject({ buscar: 'mejia' });
    });

    it('muestra el Skeleton mientras carga', async () => {
      server.use(
        http.get('/api/eventos/:eventoId/participantes', async () => {
          await delay(500);
          return undefined;
        }),
      );
      await openPage();
      expect(
        await screen.findByRole('status', { name: 'Cargando participantes' }),
      ).toBeInTheDocument();
      await screen.findByText('Ana Torres');
    });

    it('un error al cargar muestra title y message con "Reintentar"', async () => {
      server.use(
        http.get('/api/eventos/:eventoId/participantes', () =>
          HttpResponse.json(
            {
              statusCode: 403,
              title: 'Sin permiso',
              message: 'No podés ver esta lista.',
              success: false,
              data: null,
            },
            { status: 403 },
          ),
        ),
      );
      await openPage();
      expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
      expect(screen.getByText('No podés ver esta lista.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    });

    it('la paginación muestra "Página 2 de 3 · 125 participantes" y avanza con Siguiente', async () => {
      addManyParticipantsMock(MOCK_EVENT_ID, 120);
      const { router } = await openPage(`${EVENT_PATH}&pagina=2`);
      expect(await screen.findByText('Página 2 de 3 · 125 participantes')).toBeInTheDocument();

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Siguiente/ }));
      expect(await screen.findByText('Página 3 de 3 · 125 participantes')).toBeInTheDocument();
      expect(router.state.location.search).toMatchObject({ pagina: 3 });
      expect(screen.getByRole('button', { name: /Siguiente/ })).toBeDisabled();
    });

    it('la búsqueda tiene debounce, actualiza la URL y vuelve a la página 1', async () => {
      addManyParticipantsMock(MOCK_EVENT_ID, 120);
      const { router } = await openPage(`${EVENT_PATH}&pagina=2`);
      await screen.findByText('Página 2 de 3 · 125 participantes');

      // Timers falsos desde aquí: el debounce se prueba por tiempo simulado, no por el reloj real.
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
      vi.setSystemTime(TODAY);
      fireEvent.change(screen.getByLabelText('Buscar por nombre, identidad o boleto'), {
        target: { value: 'torres' },
      });
      // A los 299 ms la URL sigue igual; a los 300 ms cambia.
      act(() => vi.advanceTimersByTime(299));
      expect(router.state.location.search).toMatchObject({ pagina: 2 });
      act(() => vi.advanceTimersByTime(1));
      // Lo que sigue espera trabajo real (red simulada, render).
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(TODAY);

      await waitFor(() => expect(router.state.location.search).toMatchObject({ buscar: 'torres' }));
      // Página 1 = URL limpia (sin `pagina`).
      expect(router.state.location.search).not.toHaveProperty('pagina');
      expect(
        await screen.findByText('Página 1 de 1 · 1 participante', {}, { timeout: 5000 }),
      ).toBeInTheDocument();
    });

    it('cambiar el filtro vuelve a la página 1', async () => {
      addManyParticipantsMock(MOCK_EVENT_ID, 120);
      const { router } = await openPage(`${EVENT_PATH}&pagina=2`);
      await screen.findByText('Página 2 de 3 · 125 participantes');

      const user = userEvent.setup();
      await user.click(screen.getByRole('radio', { name: 'Presentes' }));
      await waitFor(() =>
        expect(router.state.location.search).toMatchObject({ estado: 'presentes' }),
      );
      expect(router.state.location.search).not.toHaveProperty('pagina');
      expect(await screen.findByText('Página 1 de 1 · 2 participantes')).toBeInTheDocument();
    });

    it('en móvil las filas pasan a tarjetas con el boleto grande y "Marcar presente" a lo ancho', async () => {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390);
      await openPage();
      const cards = await screen.findByRole('list', { name: 'Participantes' });
      const items = within(cards).getAllByRole('listitem');
      expect(items).toHaveLength(5);
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      const ana = items[0]!;
      expect(within(ana).getByText('#001')).toHaveClass('text-3xl', 'font-black');
      const mark = within(ana).getByRole('button', { name: 'Marcar presente a Ana Torres' });
      expect(mark).toHaveClass('w-full', 'h-11');
    });
  });

  describe('asistencia', () => {
    it('marcar presente cambia al instante, avisa con "Deshacer" y actualiza el resumen', async () => {
      // La respuesta tarda: lo que se ve antes es la actualización optimista.
      server.use(
        http.put(ATTENDANCE_URL, async () => {
          await delay(600);
          return undefined;
        }),
      );
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Marcar presente a Ana Torres' }));

      expect(within(rowOf('Ana Torres')).getByText(/^Presente · /)).toBeInTheDocument();
      expect(
        within(screen.getByLabelText('Resumen de asistencia')).getByText('3 de 5 llegaron'),
      ).toBeInTheDocument();
      expect(await screen.findByText('Marcado como presente')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument();
      // Ya confirmado por el servidor (la lista se refrescó).
      expect(within(rowOf('Ana Torres')).getByText(/^Presente · /)).toBeInTheDocument();
    });

    it('la acción "Deshacer" del aviso vuelve a invitado', async () => {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Marcar presente a Ana Torres' }));
      await user.click(await screen.findByRole('button', { name: 'Deshacer' }));
      expect(await screen.findByText('Marcado como invitado')).toBeInTheDocument();
      await waitFor(() =>
        expect(
          within(rowOf('Ana Torres')).getByRole('button', { name: 'Marcar presente a Ana Torres' }),
        ).toBeInTheDocument(),
      );
    });

    it('"Deshacer" de la fila deja al presente como invitado', async () => {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Deshacer presente de Beto Mejía' }));
      expect(await screen.findByText('Marcado como invitado')).toBeInTheDocument();
      await waitFor(() =>
        expect(
          within(rowOf('Beto Mejía')).getByRole('button', { name: 'Marcar presente a Beto Mejía' }),
        ).toBeInTheDocument(),
      );
      expect(screen.getByText('1 de 5 llegaron')).toBeInTheDocument();
    });

    it('si falla, la fila vuelve atrás y se muestra el error', async () => {
      server.use(
        http.put(ATTENDANCE_URL, async () => {
          await delay(300);
          return HttpResponse.json(
            {
              statusCode: 500,
              title: 'No se pudo marcar',
              message: 'Probá de nuevo.',
              success: false,
              data: null,
            },
            { status: 500 },
          );
        }),
      );
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Marcar presente a Ana Torres' }));
      expect(within(rowOf('Ana Torres')).getByText(/^Presente · /)).toBeInTheDocument();

      expect(await screen.findByText('No se pudo marcar')).toBeInTheDocument();
      expect(screen.getByText('Probá de nuevo.')).toBeInTheDocument();
      await waitFor(() =>
        expect(
          within(rowOf('Ana Torres')).getByRole('button', { name: 'Marcar presente a Ana Torres' }),
        ).toBeInTheDocument(),
      );
      expect(screen.getByText('2 de 5 llegaron')).toBeInTheDocument();
    });
  });

  describe('sorteo', () => {
    it('apagar el switch pide el motivo (3 a 200) y al excluir se ve en la fila', async () => {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('switch', { name: 'Excluir a Ana Torres del sorteo' }));
      const dialog = await screen.findByRole('dialog', { name: 'Excluir del sorteo' });

      // Obligatorio.
      await user.click(within(dialog).getByRole('button', { name: 'Excluir' }));
      expect(
        await within(dialog).findByText('Escribí el motivo (3 a 200 caracteres).'),
      ).toBeInTheDocument();

      await user.type(within(dialog).getByLabelText('Motivo'), 'Es familiar de un organizador');
      await user.click(within(dialog).getByRole('button', { name: 'Excluir' }));

      expect(await screen.findByText('Excluido del sorteo')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      const ana = rowOf('Ana Torres');
      expect(await within(ana).findByText('Excluido')).toBeInTheDocument();
      expect(within(ana).getByText(/Es familiar de un organizador · /)).toBeInTheDocument();
      expect(
        within(ana).getByRole('switch', { name: 'Incluir a Ana Torres en el sorteo' }),
      ).not.toBeChecked();
    });

    it('un motivo muy corto no se manda', async () => {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('switch', { name: 'Excluir a Ana Torres del sorteo' }));
      const dialog = await screen.findByRole('dialog', { name: 'Excluir del sorteo' });
      await user.type(within(dialog).getByLabelText('Motivo'), 'ab');
      await user.click(within(dialog).getByRole('button', { name: 'Excluir' }));
      expect(
        await within(dialog).findByText('Escribí el motivo (3 a 200 caracteres).'),
      ).toBeInTheDocument();
      expect(screen.queryByText('Excluido del sorteo')).not.toBeInTheDocument();
    });

    it('cancelar el diálogo deja el switch encendido y no manda nada', async () => {
      let calls = 0;
      server.events.on('request:start', ({ request }) => {
        if (request.method === 'PUT') calls += 1;
      });
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('switch', { name: 'Excluir a Ana Torres del sorteo' }));
      const dialog = await screen.findByRole('dialog', { name: 'Excluir del sorteo' });
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.getByRole('switch', { name: 'Excluir a Ana Torres del sorteo' })).toBeChecked();
      expect(calls).toBe(0);
      server.events.removeAllListeners();
    });

    it('encender a un excluido lo incluye directo', async () => {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('switch', { name: 'Incluir a Diego Paz en el sorteo' }));
      expect(await screen.findByText('Incluido en el sorteo')).toBeInTheDocument();
      await waitFor(() =>
        expect(
          within(rowOf('Diego Paz')).getByRole('switch', {
            name: 'Excluir a Diego Paz del sorteo',
          }),
        ).toBeChecked(),
      );
      expect(within(rowOf('Diego Paz')).queryByText('Excluido')).not.toBeInTheDocument();
      expect(within(rowOf('Diego Paz')).queryByText(/Organizador/)).not.toBeInTheDocument();
    });
  });

  describe('alta', () => {
    async function openAdd() {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Agregar participante' }));
      const dialog = await screen.findByRole('dialog', { name: 'Agregar participante' });
      return { user, dialog };
    }

    async function fill(user: User, dialog: HTMLElement, name: string, identidad: string) {
      await user.type(within(dialog).getByLabelText('Nombre'), name);
      await user.type(within(dialog).getByLabelText('Identidad'), identidad);
    }

    it('el botón es el primario amarillo; agrega con el boleto siguiente y cierra el modal', async () => {
      await openList();
      // Primario (amarillo con texto azul UNO), como "Nuevo evento".
      const header = screen.getByRole('button', { name: 'Agregar participante' });
      expect(header).toHaveAttribute('data-variant', 'default');
      const user = userEvent.setup();
      await user.click(header);
      const dialog = await screen.findByRole('dialog', { name: 'Agregar participante' });
      await fill(user, dialog, 'Carla Núñez', '0801199911111');
      expect(within(dialog).getByLabelText('Identidad')).toHaveValue('0801199911111');
      await user.click(within(dialog).getByRole('button', { name: 'Agregar participante' }));

      expect(await screen.findByText('Participante agregado')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(within(rowOf('Carla Núñez')).getByText('#006')).toBeInTheDocument();
      expect(screen.getByText('2 de 6 llegaron')).toBeInTheDocument();
    });

    it('un 409 "Ya está en la lista" va en el campo identidad', async () => {
      const { user, dialog } = await openAdd();
      await fill(user, dialog, 'Otra Persona', '0801199001234');
      await user.click(within(dialog).getByRole('button', { name: 'Agregar participante' }));

      expect(
        await within(dialog).findByText('Ana Torres ya tiene el boleto #001 en este evento.'),
      ).toBeInTheDocument();
      expect(within(dialog).getByLabelText('Identidad')).toHaveAttribute('aria-invalid', 'true');
      expect(screen.queryByText('Ya está en la lista')).not.toBeInTheDocument();
    });

    it('si la persona ya existía con otro nombre, se conserva y se avisa', async () => {
      const { user, dialog } = await openAdd();
      await fill(user, dialog, 'Jose R', '0801199403579');
      await user.click(within(dialog).getByRole('button', { name: 'Agregar participante' }));

      expect(
        await screen.findByText(
          'Esa identidad ya estaba registrada como «José Ramírez»; se conservó ese nombre.',
        ),
      ).toBeInTheDocument();
      expect(
        await within(screen.getByRole('table')).findByText('José Ramírez'),
      ).toBeInTheDocument();
    });

    it('un 400 del servidor va en el campo', async () => {
      server.use(
        http.post('/api/eventos/:eventoId/participantes', () =>
          HttpResponse.json(
            {
              statusCode: 400,
              title: 'Datos inválidos',
              message: 'Revisa los campos marcados.',
              success: false,
              data: [{ path: 'name', message: 'Nombre raro' }],
            },
            { status: 400 },
          ),
        ),
      );
      const { user, dialog } = await openAdd();
      await fill(user, dialog, 'Carla Núñez', '0801199911111');
      await user.click(within(dialog).getByRole('button', { name: 'Agregar participante' }));
      expect(await within(dialog).findByText('Nombre raro')).toBeInTheDocument();
    });
  });

  describe('acciones', () => {
    async function openMenu(name: string, item: string) {
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: `Acciones de ${name}` }));
      const menu = await screen.findByRole('menu');
      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((entry) => entry.textContent?.trim()),
      ).toEqual(['Editar', 'Quitar de la lista']);
      await user.click(within(menu).getByRole('menuitem', { name: item }));
      return user;
    }

    it('editar cambia el nombre y avisa si la persona está en otros eventos', async () => {
      await openList();
      const user = await openMenu('Ana Torres', 'Editar');
      const dialog = await screen.findByRole('dialog', { name: 'Editar participante' });
      const name = within(dialog).getByLabelText('Nombre');
      await user.clear(name);
      await user.type(name, 'Ana Torres Díaz');
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

      expect(await screen.findByText('Participante actualizado')).toBeInTheDocument();
      expect(
        await screen.findByText('El cambio se ve en los 2 eventos de esta persona.'),
      ).toBeInTheDocument();
      expect(await screen.findByText('Ana Torres Díaz')).toBeInTheDocument();
    });

    it('editar a una identidad repetida muestra el 409 en el campo', async () => {
      await openList();
      const user = await openMenu('Beto Mejía', 'Editar');
      const dialog = await screen.findByRole('dialog', { name: 'Editar participante' });
      const identidad = within(dialog).getByLabelText('Identidad');
      await user.clear(identidad);
      await user.type(identidad, '0801199001234');
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
      expect(
        await within(dialog).findByText('Ya hay una persona con esa identidad: Ana Torres.'),
      ).toBeInTheDocument();
    });

    it('editar a alguien que ya no está (404) avisa con el message y cierra', async () => {
      await openList();
      server.use(
        http.patch('/api/eventos/:eventoId/participantes/:participanteId', () =>
          HttpResponse.json(
            {
              statusCode: 404,
              title: 'Participante no encontrado',
              message: 'Puede que lo hayan quitado de la lista. Actualizá la lista.',
              success: false,
              data: null,
            },
            { status: 404 },
          ),
        ),
      );
      const user = await openMenu('Ana Torres', 'Editar');
      const dialog = await screen.findByRole('dialog', { name: 'Editar participante' });
      await user.type(within(dialog).getByLabelText('Nombre'), ' X');
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
      expect(await screen.findByText('Participante no encontrado')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('quitar de la lista pide confirmación con el boleto y quita al participante', async () => {
      await openList();
      const user = await openMenu('Ana Torres', 'Quitar de la lista');
      const dialog = await screen.findByRole('alertdialog');
      expect(dialog).toHaveTextContent('¿Quitar a Ana Torres de la lista?');
      expect(dialog).toHaveTextContent(
        'Se quita a Ana Torres de la lista de este evento. Su boleto #001 no se vuelve a usar.',
      );
      await user.click(within(dialog).getByRole('button', { name: 'Quitar de la lista' }));
      expect(await screen.findByText('Participante quitado de la lista')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByText('Ana Torres')).not.toBeInTheDocument());
      expect(screen.getByText('2 de 4 llegaron')).toBeInTheDocument();
    });

    it('quitar a alguien que ganó un premio (409) muestra title y message', async () => {
      await openList();
      const user = await openMenu('Elena Cruz', 'Quitar de la lista');
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: 'Quitar de la lista' }));
      expect(await within(dialog).findByText('No se puede quitar de la lista')).toBeInTheDocument();
      expect(within(dialog).getByText('Ganó un premio en este evento.')).toBeInTheDocument();
      expect(
        within(dialog).queryByRole('button', { name: 'Quitar de la lista' }),
      ).not.toBeInTheDocument();
      expect(screen.getByText('Elena Cruz')).toBeInTheDocument();
    });
  });

  describe('importación', () => {
    const csv = (rows: string[]) =>
      new File([['Nombre,Identidad', ...rows].join('\n')], 'lista.csv', { type: 'text/csv' });

    async function startImport(file: File) {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Importar' }));
      const dialog = await screen.findByRole('dialog');
      await user.upload(within(dialog).getByLabelText(/Archivo/), file);
      await user.click(within(dialog).getByRole('button', { name: 'Importar' }));
      return { user, dialog };
    }

    const progreso = (overrides: Record<string, unknown> = {}) => ({
      id: 'imp-1',
      eventoId: MOCK_EVENT_ID,
      estado: 'procesando',
      total: 40_000,
      procesadas: 12_500,
      agregados: 12_000,
      personasNuevas: 11_000,
      yaEnLista: 400,
      invalidas: 100,
      repetidas: 0,
      ...overrides,
    });

    it('el título dice a qué evento se importa; el selector está en español', async () => {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Importar' }));
      const dialog = await screen.findByRole('dialog', { name: 'Importar a Fiesta de fin de año' });
      expect(within(dialog).getByText('Ningún archivo elegido')).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Elegir archivo' })).toBeInTheDocument();
      await user.upload(within(dialog).getByLabelText(/Archivo/), csv(['Ana,0801199911111']));
      expect(within(dialog).getByText('lista.csv')).toBeInTheDocument();
    });

    it('descarga la plantilla desde el diálogo', async () => {
      await openList();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Importar' }));
      const create = vi.fn(() => 'blob:plantilla');
      URL.createObjectURL = create;
      URL.revokeObjectURL = vi.fn();
      await user.click(await screen.findByRole('button', { name: /Descargar plantilla/ }));
      expect(create).toHaveBeenCalledTimes(1);
    });

    it('un archivo sin las columnas muestra el error del diálogo y no manda nada', async () => {
      let calls = 0;
      server.events.on('request:start', ({ request }) => {
        if (request.url.endsWith('/importaciones')) calls += 1;
      });
      await startImport(new File(['A,B\n1,2'], 'x.csv'));
      expect(
        await screen.findByText('El archivo tiene que tener las columnas Nombre e Identidad.'),
      ).toBeInTheDocument();
      expect(calls).toBe(0);
      server.events.removeAllListeners();
    });

    it('la barra pasa por "Importando… x de y" y muestra el resultado con los avisos', async () => {
      const { user, dialog } = await startImport(
        csv([
          'Carla Núñez,0801199911111',
          'Mala,123',
          'Doble,0801199911111',
          'Ana Torres,0801199001234',
        ]),
      );

      await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
      const source = FakeEventSource.last;
      expect(source.url).toMatch(/^\/api\/participantes\/importaciones\/.+\/eventos$/);

      act(() =>
        source.emit('progreso', {
          statusCode: 200,
          title: 'Importando participantes',
          message: 'Procesadas 12500 de 40000 filas.',
          success: true,
          data: { importacion: progreso() },
        }),
      );
      expect(await within(dialog).findByText('Importando… 12.500 de 40.000')).toBeInTheDocument();
      // El botón de la pantalla sigue el avance aunque el diálogo se cierre.
      expect(screen.getAllByText('Importando… 31 %').length).toBeGreaterThan(0);

      act(() =>
        source.emit('fin', {
          statusCode: 200,
          title: 'Importación terminada',
          message: 'Se agregó 1 participante a la lista (1 ya estaba).',
          success: true,
          data: {
            importacion: progreso({
              avisosOmitidos: 7,
              estado: 'terminada',
              total: 4,
              procesadas: 4,
              agregados: 1,
              personasNuevas: 1,
              yaEnLista: 1,
              invalidas: 1,
              repetidas: 1,
            }),
          },
          warnings: [
            { fila: 3, identidad: '123', motivo: 'Identidad inválida' },
            { fila: 4, identidad: '0801199911111', motivo: 'Repetida en la fila 2' },
          ],
        }),
      );
      expect(
        await within(dialog).findByText('Se agregó 1 participante a la lista (1 ya estaba).'),
      ).toBeInTheDocument();
      // Agregados, ya estaban en la lista, inválidas y repetidas.
      for (const label of ['Agregados', 'Ya estaban en la lista', 'Inválidas', 'Repetidas']) {
        expect(within(dialog).getByText(label).previousElementSibling).toHaveTextContent('1');
      }
      expect(within(dialog).getByText('Identidad inválida')).toBeInTheDocument();
      expect(within(dialog).getByText('Repetida en la fila 2')).toBeInTheDocument();
      expect(within(dialog).getByText('y 7 más')).toBeInTheDocument();
      expect(
        within(dialog).getByRole('button', { name: /Descargar avisos \(CSV\)/ }),
      ).toBeInTheDocument();
      // `fin` cierra el EventSource (si no, se reconecta solo).
      expect(source.readyState).toBe(FakeEventSource.CLOSED);

      await user.click(within(dialog).getByRole('button', { name: 'Listo' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(useParticipantImportStore.getState().phase.kind).toBe('idle');
    });

    it('al terminar se refresca la lista del evento importado', async () => {
      const { user, dialog } = await startImport(csv(['Carla Núñez,0801199911111']));
      await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
      // El mock ya agregó a Carla Núñez al procesar el POST: `fin` refresca la lista.
      act(() =>
        FakeEventSource.last.emit('fin', {
          statusCode: 200,
          title: 'Importación terminada',
          message: 'Se agregó 1 participante a la lista.',
          success: true,
          data: {
            importacion: progreso({
              avisosOmitidos: 0,
              estado: 'terminada',
              total: 1,
              procesadas: 1,
              agregados: 1,
              yaEnLista: 0,
              invalidas: 0,
            }),
          },
        }),
      );
      await within(dialog).findByText('Se agregó 1 participante a la lista.');
      await user.click(within(dialog).getByRole('button', { name: 'Listo' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(await within(screen.getByRole('table')).findByText('Carla Núñez')).toBeInTheDocument();
    });

    it('un 409 con una importación en curso de este evento se engancha a ella', async () => {
      setRunningImportMock('imp-en-curso', MOCK_EVENT_ID);
      await startImport(csv(['Carla Núñez,0801199911111']));
      await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
      expect(FakeEventSource.last.url).toBe(
        '/api/participantes/importaciones/imp-en-curso/eventos',
      );
      expect(screen.queryByText(/Hay una importación en curso en/)).not.toBeInTheDocument();
    });

    it('si la importación en curso es de otro evento, el modal lo dice y muestra su barra', async () => {
      setRunningImportMock('imp-otro', MOCK_OTHER_EVENT_ID, 200);
      const { dialog } = await startImport(csv(['Carla Núñez,0801199911111']));
      await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
      expect(FakeEventSource.last.url).toBe('/api/participantes/importaciones/imp-otro/eventos');
      expect(
        await within(dialog).findByText(
          'Hay una importación en curso en Día de la familia UNO. Esperá a que termine.',
        ),
      ).toBeInTheDocument();
      act(() =>
        FakeEventSource.last.emit('progreso', {
          statusCode: 200,
          title: 'Importando participantes',
          message: 'x',
          success: true,
          data: {
            importacion: progreso({
              id: 'imp-otro',
              eventoId: MOCK_OTHER_EVENT_ID,
              total: 200,
              procesadas: 90,
            }),
          },
        }),
      );
      expect(await within(dialog).findByText('Importando… 90 de 200')).toBeInTheDocument();
    });

    it('se puede cerrar el diálogo mientras importa y al volver a abrirlo se reengancha', async () => {
      const { user, dialog } = await startImport(csv(['Carla Núñez,0801199911111']));
      await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
      act(() =>
        FakeEventSource.last.emit('progreso', {
          statusCode: 200,
          title: 'Importando participantes',
          message: 'x',
          success: true,
          data: { importacion: progreso({ total: 200, procesadas: 90 }) },
        }),
      );
      expect(await within(dialog).findByText('Importando… 90 de 200')).toBeInTheDocument();

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      // Sigue conectado y el botón muestra el avance.
      expect(FakeEventSource.last.readyState).not.toBe(FakeEventSource.CLOSED);
      const button = screen.getByRole('button', { name: 'Importando… 45 %' });
      await user.click(button);
      expect(await screen.findByText('Importando… 90 de 200')).toBeInTheDocument();
    });

    it('un `fallo` muestra title y message y aclara que lo agregado quedó guardado', async () => {
      const { dialog } = await startImport(csv(['Carla Núñez,0801199911111']));
      await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
      act(() =>
        FakeEventSource.last.emit('fallo', {
          statusCode: 500,
          title: 'La importación se interrumpió',
          message:
            'Se agregaron 3 participantes antes de que se interrumpiera. Podés volver a importar el mismo archivo: lo que ya estaba en la lista se saltea.',
          success: false,
          data: null,
        }),
      );
      const alert = await within(dialog).findByRole('alert');
      expect(alert).toHaveTextContent('La importación se interrumpió');
      expect(alert).toHaveTextContent(
        'Se agregaron 3 participantes antes de que se interrumpiera.',
      );
      expect(FakeEventSource.last.readyState).toBe(FakeEventSource.CLOSED);
    });

    it('si el stream se corta pide el estado por Axios y muestra el resultado', async () => {
      const { dialog } = await startImport(csv(['Carla Núñez,0801199911111']));
      await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
      act(() => FakeEventSource.last.fail(true));
      // El mock ya terminó de procesar: GET /importaciones/:id responde el `fin` completo.
      server.use(
        http.get('/api/participantes/importaciones/:id', () =>
          HttpResponse.json({
            statusCode: 200,
            title: 'Importación',
            message: 'Procesadas 1 de 1 filas.',
            success: true,
            data: {
              importacion: progreso({
                avisosOmitidos: 0,
                estado: 'terminada',
                total: 1,
                procesadas: 1,
                agregados: 1,
                personasNuevas: 1,
                yaEnLista: 0,
                invalidas: 0,
              }),
            },
            warnings: [],
          }),
        ),
      );
      // El resultado se arma con la misma redacción que el evento `fin`.
      expect(
        await within(dialog).findByText('Se agregó 1 participante a la lista.'),
      ).toBeInTheDocument();
    });

    it('si el stream se corta y la importación ya no existe (404) lo dice', async () => {
      const { dialog } = await startImport(csv(['Carla Núñez,0801199911111']));
      await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
      server.use(
        http.get('/api/participantes/importaciones/:id', () =>
          HttpResponse.json(
            {
              statusCode: 404,
              title: 'Importación no encontrada',
              message: 'La importación venció o no existe.',
              success: false,
              data: null,
            },
            { status: 404 },
          ),
        ),
      );
      act(() => FakeEventSource.last.fail(true));
      expect(
        await within(dialog).findByText(
          'La importación ya no está disponible. Revisá la lista: lo importado quedó guardado.',
        ),
      ).toBeInTheDocument();
    });
  });
});
