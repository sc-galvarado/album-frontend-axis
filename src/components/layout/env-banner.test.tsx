import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EnvBannerFrame } from '@/components/layout/env-banner';
import type { AppEnv } from '@/config/runtime-config';
import { RuntimeConfigContext } from '@/config/runtime-config-context';

function renderWithEnv(env: AppEnv) {
  return render(
    <RuntimeConfigContext.Provider value={{ env }}>
      <EnvBannerFrame>
        <p>contenido</p>
      </EnvBannerFrame>
    </RuntimeConfigContext.Provider>,
  );
}

describe('franja de ambiente', () => {
  it('muestra "Ambiente de pruebas" con env pruebas', () => {
    renderWithEnv('pruebas');
    expect(screen.getByText('Ambiente de pruebas')).toBeInTheDocument();
  });

  it('no muestra "Ambiente de pruebas" en local (solo la franja "Local")', () => {
    renderWithEnv('local');
    expect(screen.queryByText('Ambiente de pruebas')).not.toBeInTheDocument();
    expect(screen.getByText('Local')).toBeInTheDocument();
  });

  it('no muestra ninguna franja en prod', () => {
    renderWithEnv('prod');
    expect(screen.queryByText('Ambiente de pruebas')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('contenido')).toBeInTheDocument();
  });

  it('publica el alto de la franja en <html> (para los portales) y lo saca al desmontar', () => {
    const { unmount } = renderWithEnv('local');
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--env-banner-h')).toBe('1.25rem');
    unmount();
    expect(root.style.getPropertyValue('--env-banner-h')).toBe('');
  });

  it('en prod no toca <html>', () => {
    renderWithEnv('prod');
    expect(document.documentElement.style.getPropertyValue('--env-banner-h')).toBe('');
  });
});
