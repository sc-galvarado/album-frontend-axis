# album-frontend

SPA de la plataforma de eventos internos (álbum de fotos) con la marca Axis.
Consume la API de [`album-backend`](../../Proyectos-backend/album-backend), donde vive toda la
documentación del proyecto (`docs/`), incluido el registro de contratos de la API
(`docs/api/contratos.md`).

Stack: Vite + React + TypeScript (`strict`), TanStack Router (file-based), TanStack Query,
React Hook Form + zod, Tailwind CSS + shadcn/ui, Sonner, MSW, vitest + Testing Library,
Playwright.

## Requisitos

- **Node 22** (`node -v` → `v22.x`).
- **pnpm**, en la versión fijada en `packageManager` de `package.json` (con corepack:
  `corepack enable`).
- Para las pruebas e2e: Chromium de Playwright (`pnpm exec playwright install chromium`).

## Primeros pasos

```bash
pnpm install
cp .env.example .env   # opcional: los valores por defecto sirven para desarrollo
pnpm dev               # http://localhost:5173
```

### Levantarlo junto al backend

En desarrollo el navegador ve un solo origen: Vite hace de proxy de `/api` hacia el backend
(por defecto `http://localhost:3000`, o `API_PROXY_TARGET` del `.env`). El proxy no corta las
conexiones largas (las usa el tiempo real por SSE). En los ambientes desplegados ese papel lo
cumple nginx, por eso **toda llamada a la API usa rutas relativas `/api/...`**.

1. En `album-backend`: levantá la base (`docker compose up -d`) y el servidor (`pnpm dev`),
   que escucha en el puerto 3000 (ver su README).
2. En este repo: `pnpm dev` y abrí <http://localhost:5173/estado>. Tiene que decir
   **"API en línea"** y la base **"ok"**.

### Usar los mocks (sin backend)

Con `VITE_USE_MOCKS=true` en el `.env` (o `VITE_USE_MOCKS=true pnpm dev`), MSW responde `/api`
en el navegador con los handlers de `src/mocks/`, tomados de los ejemplos de
`docs/api/contratos.md`. Los mocks:

- se activan **solo** en `pnpm dev` y con esa variable en `true`;
- **nunca entran al build** de producción (ni el código ni `mockServiceWorker.js`, que lo sirve
  el plugin `msw/vite` solo en desarrollo).

Escenarios: por defecto todo responde ok. Para ver el 503 de base caída en `/estado`, en la
consola del navegador: `localStorage.setItem('mocks:health', 'base-caida')` y recargá
(`localStorage.removeItem('mocks:health')` para volver).

### Ambiente en tiempo de ejecución

Al arrancar, la app lee `/config.json` (`{ "env": "local" | "pruebas" | "prod" }`). En desarrollo
lo sirve `public/config.json` (`local`); en los ambientes desplegados lo sirve nginx. Con
`pruebas` se ve la franja **"Ambiente de pruebas"** en todas las pantallas; con `local`, una
franja chica "Local"; con `prod`, nada. Si `/config.json` no carga, la app funciona como `prod`.

## Scripts

| Script           | Qué hace                                                                  |
| ---------------- | ------------------------------------------------------------------------- |
| `pnpm dev`       | Servidor de desarrollo en el puerto 5173, con el proxy de `/api`.         |
| `pnpm build`     | `tsc -b && vite build` → `dist/`.                                         |
| `pnpm preview`   | Sirve `dist/` en el puerto 4173 (con el mismo proxy de `/api`).           |
| `pnpm typecheck` | Chequeo de tipos de todo el proyecto.                                     |
| `pnpm lint`      | ESLint (flat config + typescript-eslint + reglas de hooks de React).      |
| `pnpm format`    | Prettier sobre todo el repo.                                              |
| `pnpm test`      | vitest + Testing Library + jsdom, con MSW en modo node.                   |
| `pnpm test:e2e`  | Playwright (Chromium), proyectos `movil` (390px) y `escritorio` (1280px). |

### Pruebas e2e

`pnpm test:e2e` levanta Vite solo (sin mocks) o reutiliza uno que ya esté corriendo en el 5173. **El backend tiene que estar corriendo** en `http://localhost:3000` (con su base arriba):
el smoke de `/estado` verifica "API en línea" contra la API real.

- El login del Admin (`e2e/auth.spec.ts`) lee las credenciales de `E2E_ADMIN_USERNAME` y
  `E2E_ADMIN_PASSWORD` (las del admin de desarrollo del `.env` del backend; nunca en el código).
- El registro del invitado (`e2e/registro.spec.ts`) usa una identidad aleatoria por prueba.
- El backend limita el login a 5 intentos fallidos y el registro a 20 por minuto por IP: si
  corrés los e2e varias veces seguidas y aparece un `429`, esperá un minuto.

## Despliegue

El CI mira solo `main` (`dev` se prueba en local). En cada PR a `main`, GitHub Actions corre las
pruebas y el build de Docker. Al hacer merge, un runner self-hosted dispara el webhook del stack de
Portainer de producción (job `deploy`, environment `production`), según la guía de despliegue de la empresa. El paso a paso (GitHub, runner, stacks y variables) está en el
runbook `docs/despliegue.md` de `album-backend`.

| Archivo                       | Qué es                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `Dockerfile`                  | Build de Vite (Node 22 + pnpm) y runtime nginx sin root en el puerto 8080.                           |
| `nginx/default.conf.template` | Proxy de `/api` al backend, `/config.json` según `APP_ENV`, cachés y fallback de SPA.                |
| `compose.deploy.yaml`         | El que usa Portainer, igual para los dos ambientes. Se une a la red `album-<env>-net`.               |
| `.env.deploy.example`         | Variables de cada stack (`APP_ENV`, `FRONTEND_HOST_PORT`, `BACKEND_UPSTREAM`, `TRUSTED_PROXY_CIDR`). |
| `.github/workflows/ci-cd.yml` | `test`, `docker` y `deploy` (este último solo en push o a mano, nunca en un PR).                     |

- `/version.json` (`{ "builtAt": <segundos> }`) se genera en el build: el deploy espera a que sea
  posterior al webhook y después que `/api/health/live` responda 200 a través de nginx.
- El stack del backend del mismo ambiente se levanta **antes**: crea la red. Si el backend no
  está, nginx igual arranca y `/api` responde 502 hasta que aparece.

### Detrás de un proxy con HTTPS

La cadena en producción es **teléfono → proxy de TI (HTTPS) → nginx del frontend (`:10077` en el
host, `8080` en el contenedor) → backend**.

- `TRUSTED_PROXY_CIDR` (un solo CIDR, por ejemplo `10.20.30.40/32` o `10.20.30.0/24`; default
  `127.0.0.1/32` = ningún proxy de confianza) es el proxy de TI. **Solo** las conexiones que vienen de
  ahí pueden decir la IP real del teléfono (`X-Forwarded-For`) y que la conexión original era HTTPS
  (`X-Forwarded-Proto`). De cualquier otro origen esos headers se ignoran, así nadie puede falsear su IP.
- Al backend, nginx le manda **un solo** `X-Forwarded-For` (la IP real ya resuelta, que reemplaza
  al que venía) y el protocolo real en `X-Forwarded-Proto`; el backend sigue con `TRUST_PROXY=1`.
  Con HTTPS la cookie del Admin sale `Secure` y los límites cuentan la IP del teléfono.
- `Strict-Transport-Security: max-age=31536000` (sin `includeSubDomains`) se manda solo si la conexión
  original es HTTPS.
- Si alguien entra directo por `http://<host>:10077`, todo funciona igual (sin `Secure` ni HSTS).
- **Cómo averiguar la IP del proxy de TI:** el log de acceso muestra `conn=<IP de la conexión>
real=<IP del teléfono> proto=<http|https>`. Entrá una vez por el dominio, mirá `conn=` en los logs
  del contenedor en Portainer y cargá ese valor (o su red) en `TRUSTED_PROXY_CIDR`.

## Estructura

```
src/
  api/            cliente HTTP (único fetch), QueryClient, helpers de errores
    contracts/    copia de los esquemas zod de docs/api/contratos.md, por módulo
    core/         query keys y queries del módulo Core
  components/
    layout/       layouts público y admin; franja de ambiente
    ui/           componentes de shadcn/ui adaptados a la marca Axis
  config/         configuración de ambiente en tiempo de ejecución (/config.json)
  features/       pantallas con lógica (por ahora, /estado)
  mocks/          handlers de MSW (navegador y node)
  routes/         rutas file-based de TanStack Router (routeTree.gen.ts se genera solo)
  test/           setup de vitest y helpers
e2e/              pruebas de Playwright
```

Reglas: ningún `fetch` fuera de `src/api/client.ts`; colores solo con las variables del tema
(`src/index.css`); el logo de Axis va siempre sobre blanco, tal cual (sin redibujar ni recolorear); controles táctiles de
al menos 44px.
