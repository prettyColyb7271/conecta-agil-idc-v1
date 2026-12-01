# Paso E7 — Páginas de error propias

## Estado

Implementado en la rama `paso-e7-errores`, desde `desarrollo` (`c01d6eb`, M1 aprobado), en una copia aislada. E7 **no está aprobado** (pendiente de revisión del supervisor). No hubo push, merge, Vercel, `:3140`, base real ni `.env.local`. Sin migración.

Commits: `9de91c3` (código y pruebas) y el commit de documentación que lo sigue (hash final en el tablero).

## Qué se hizo

- `app/not-found.tsx`: «No encontramos esta página», con el texto de ayuda y el botón «Volver al inicio» (a `/`; el login ya redirige a cada rol si hay sesión). Estado 404 y título «Página no encontrada · Conecta Ágil».
- `app/error.tsx` y `app/global-error.tsx`: «Algo salió mal», «Intentar de nuevo» (`reset()`) y «Volver al inicio»; muestran «Código de referencia» solo si hay `digest` y nunca el mensaje, la pila ni rutas. `global-error` trae su propio `<html lang="es">` con estilos en línea.
- `components/PaginaError.tsx` (nuevo): marco común (barra `#0d1f33` con logo, sin iconos, y `Panel` de `ui.tsx` de 560 px como máximo sobre `#dbe8f5`). No se modificó ningún componente existente.
- `app/api/[...ruta]/route.ts`: las rutas `/api/...` inexistentes responden JSON 404 en lugar del HTML de la página.
- `app/prueba-error/page.tsx` y `proxy.ts`: la ruta de prueba lanza un error solo con `E2E_PROBAR_ERRORES=1`. Sin la variable, el `proxy` la reescribe a una ruta inexistente y devuelve un **404 real**. **Desviación del prompt:** `notFound()` dentro de la página devolvía estado 200 (Next 16 con Cache Components ya envió los encabezados al hacer streaming), por eso el rechazo se hace en el `proxy`. La variable solo la usa la suite nueva.
- El modo oscuro no aplica a estas páginas (no tienen el botón de tema; igual que el login).

## Pruebas

- Nueva `tests/e2e/supervisor-e7-errores.mjs` (29 ✅), registrada en `isolated.mjs` (puertos 3223 y 3224).
- `supervisor-d1-demo.mjs` suma una comprobación del 404 en demo (19 → 20 ✅).
- Diseño protegido: `git diff c01d6eb -- app/globals.css app/layout.tsx components/AuthShell.tsx components/ui.tsx components/AppShell.tsx` vacío (comprobado por la suite).

## Verificación

Lint, `tsc`, `plantillas:check`, build local y build demo en exit 0. Regresión completa en copia aislada sin `.env.local` (`npm run test:e2e:isolated`):

**1,334 ✅ / 0 ❌ en 42 suites con conteo** (1,304 anteriores + 29 de E7 + 1 de demo). E7 29, M1 62, D1c 25, demo 20, B3 20, migración 017 10, chat 61.

## Capturas

57 («No encontramos esta página», escritorio) y 58 («Algo salió mal», celular 390 × 844) en `docs/reporte/capturas/`, con datos ficticios.

## Pendiente

Revisión del supervisor.
