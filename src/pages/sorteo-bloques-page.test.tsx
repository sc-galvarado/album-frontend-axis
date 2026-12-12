import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setMockSession } from '@/mocks/handlers/auth.handlers';
import { MOCK_EVENT_ID } from '@/mocks/handlers/event-participants.handlers';
import {
  MOCK_ELEGIBLES,
  getMockRaffle,
  orderRequests,
  seedPrize,
  seedRaffle,
} from '@/mocks/handlers/raffles.handlers';
import { renderApp } from '@/test/render-app';

async function openRaffle(id: string) {
  const result = renderApp(`/admin/sorteos/${id}/bloques`);
  await screen.findByTestId('prize-inventory', undefined, { timeout: 8000 });
  return result;
}

const rows = () => screen.queryAllByTestId('prize-row');
const names = () => rows().map((row) => within(row).getAllByText(/./)[0]?.textContent);

function setup(estado: 'borrador' | 'abierto' | 'cerrado' = 'borrador') {
  const sorteo = seedRaffle(MOCK_EVENT_ID, { nombre: 'Sorteo de cierre', estado });
  const tv = seedPrize(sorteo.id, 'Smart TV', 1);
  const vale = seedPrize(sorteo.id, 'Vale de compras', 3, { foto: true });
  return { sorteo, tv, vale };
}

describe('/admin/sorteos/$id/bloques', () => {
  beforeEach(() => setMockSession(true));

  it('muestra el encabezado, el resumen y el inventario en orden', async () => {
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    expect(screen.getByRole('heading', { level: 1, name: 'Sorteo de cierre' })).toBeInTheDocument();
    expect(screen.getByTestId('summary-premios')).toHaveTextContent('4');
    expect(screen.getByTestId('summary-elegibles')).toHaveTextContent(String(MOCK_ELEGIBLES));
    expect(screen.getByText('presentes que no están excluidos')).toBeInTheDocument();
    expect(names()).toEqual(['Smart TV', 'Vale de compras']);
    expect(screen.getByRole('link', { name: /Sorteos del evento/ })).toHaveAttribute(
      'href',
      `/admin/sorteos?evento=${MOCK_EVENT_ID}`,
    );
  });

  it('cambia el estado con el selector segmentado', async () => {
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Abierto' }));
    await waitFor(() => expect(getMockRaffle(sorteo.id)?.estado).toBe('abierto'));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Abierto' })).toBeChecked());
  });

  it('edita el sorteo desde el encabezado', async () => {
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar sorteo' });
    const name = within(dialog).getByLabelText('Nombre');
    await user.clear(name);
    await user.type(name, 'Sorteo final');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sorteo final' }),
    ).toBeInTheDocument();
  });

  it('agrega un premio y valida la cantidad', async () => {
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    const form = within(
      screen.getByRole('heading', { name: 'Agregar premio' }).parentElement as HTMLElement,
    );
    await user.type(form.getByLabelText('Premio'), 'Bicicleta');
    await user.clear(form.getByLabelText('Cantidad'));
    await user.type(form.getByLabelText('Cantidad'), '0');
    await user.click(form.getByRole('button', { name: 'Agregar premio' }));
    expect(await form.findByText(/entero entre 1 y 1000/)).toBeInTheDocument();
    await user.clear(form.getByLabelText('Cantidad'));
    await user.type(form.getByLabelText('Cantidad'), '2');
    await user.click(form.getByRole('button', { name: 'Agregar premio' }));
    await waitFor(() => expect(names()).toEqual(['Smart TV', 'Vale de compras', 'Bicicleta']));
    expect(screen.getByTestId('summary-premios')).toHaveTextContent('6');
  });

  it('edita un premio', async () => {
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Más acciones de Smart TV' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar premio' });
    const qty = within(dialog).getByLabelText('Cantidad');
    await user.clear(qty);
    await user.type(qty, '5');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(screen.getByTestId('summary-premios')).toHaveTextContent('8'));
  });

  it('elimina un premio tras confirmar', async () => {
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Más acciones de Vale de compras' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Eliminar' }));
    expect(
      await screen.findByText('Se elimina "Vale de compras" (×3) del inventario.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(names()).toEqual(['Smart TV']));
  });

  it('reordena con ▲▼ mandando el orden completo', async () => {
    const { sorteo, tv, vale } = setup();
    await openRaffle(sorteo.id);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Subir Vale de compras' }));
    await waitFor(() => expect(names()).toEqual(['Vale de compras', 'Smart TV']));
    await waitFor(() => expect(orderRequests).toEqual([[vale.id, tv.id]]));
  });

  it('si el reordenamiento falla, vuelve al orden anterior', async () => {
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    // El sorteo se cierra por otro lado: el orden responde 409.
    const raffle = getMockRaffle(sorteo.id);
    if (raffle) raffle.estado = 'cerrado';
    await userEvent.setup().click(screen.getByRole('button', { name: 'Subir Vale de compras' }));
    await waitFor(() => expect(names()).toEqual(['Smart TV', 'Vale de compras']));
  });

  it('sube y quita la foto de un premio', async () => {
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Más acciones de Smart TV' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cambiar foto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Agregar foto' });
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['x'], 'tv.png', { type: 'image/png' }));
    expect(
      await within(dialog).findByAltText('Vista previa de la foto elegida'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Subir foto' }));
    expect(await screen.findByAltText('Foto de Smart TV')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Más acciones de Smart TV' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Quitar foto' }));
    await waitFor(() => expect(screen.queryByAltText('Foto de Smart TV')).not.toBeInTheDocument());
  });

  it('una foto que el servidor rechaza (415) muestra el error', async () => {
    const failure = vi.spyOn(toast, 'error');
    const { sorteo } = setup();
    await openRaffle(sorteo.id);
    const user = userEvent.setup({ applyAccept: false });
    await user.click(screen.getByRole('button', { name: 'Más acciones de Smart TV' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cambiar foto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Agregar foto' });
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      await user.upload(input, new File(['x'], 'doc.gif', { type: 'image/gif' }));
    });
    await user.click(within(dialog).getByRole('button', { name: 'Subir foto' }));
    await waitFor(() =>
      expect(failure).toHaveBeenCalledWith('Formato no soportado', {
        description: 'Solo se pueden subir fotos JPEG, PNG o WebP.',
      }),
    );
  });

  it('un sorteo cerrado es de solo lectura', async () => {
    const { sorteo } = setup('cerrado');
    await openRaffle(sorteo.id);
    expect(
      screen.getByText('El sorteo está cerrado. Volvé a abrirlo para cambiar el inventario.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Subir Vale/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Agregar premio' })).not.toBeInTheDocument();
    expect(names()).toEqual(['Smart TV', 'Vale de compras']);
  });

  it('un sorteo que no existe vuelve a Sorteos', async () => {
    const { router } = renderApp('/admin/sorteos/00000000-0000-4000-8000-0000000000ff/bloques');
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/sorteos'), {
      timeout: 8000,
    });
  });
});
