import { describe, expect, it } from 'vitest';

import { DEFAULT_ADMIN_ROUTE, resolveLoginRedirect } from '@/lib/login-redirect';

describe('resolveLoginRedirect', () => {
  it.each([
    ['/admin/eventos', '/admin/eventos'],
    ['/admin/participantes?estado=presentes', '/admin/participantes?estado=presentes'],
    ['/admin', '/admin'],
    ['/admin/presentacion/3', '/admin/presentacion/3'],
  ])('acepta la ruta interna %s', (redirect, expected) => {
    expect(resolveLoginRedirect(redirect)).toBe(expected);
  });

  it.each([
    [undefined],
    [''],
    ['https://otro.sitio/admin'],
    ['//otro.sitio/admin'],
    ['/admin\\..\\otro'],
    ['/admin/eventos\n'],
    ['/\\otro.sitio'],
    ['/administracion'],
    ['/evento/fiesta/album'],
    ['/tombola/3'],
    ['javascript:alert(1)'],
    ['/admin/login'],
    ['/admin/login?redirect=/admin/eventos'],
  ])('ignora %s y va a /admin/eventos', (redirect) => {
    expect(resolveLoginRedirect(redirect)).toBe(DEFAULT_ADMIN_ROUTE);
  });
});
