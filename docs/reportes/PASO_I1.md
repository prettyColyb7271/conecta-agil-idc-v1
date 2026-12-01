# Paso I1 — Inglés en la app (I1a + I1b, sin botón EN/ES)

## Estado

**Parcial.** Se terminaron **I1a (infraestructura)** e **I1b (cliente)** y la rama queda en verde. **No se hicieron I1c ni I1d** (gestor, admin y pantallas comunes) y **no se montó el botón EN/ES**, tal como pide el prompt cuando la noche no alcanza: nunca un botón que deja la app a medias. **No está aprobado** (pendiente de revisión del supervisor). Rama `paso-i1-ingles`, desde `paso-e2-reportes` (`792108f`), en copia aislada. Sin push, merge, Vercel, `:3140`, base real ni `.env.local`. Sin migración ni dependencias nuevas. No se cambió el diseño.

Commits: `62bbae0` (infraestructura y suite) y `e522129` (ajuste de la prueba M1 y avisos de lint). El commit de documentación que los sigue figura en el tablero.

## Qué se hizo (I1a)

- **Diccionarios** `lib/i18n/es.ts` y `lib/i18n/en.ts` con las mismas claves (en `en` está tipado contra `es`, así que `tsc` falla si falta una). Áreas hechas: `comun`, `glosario`, `semaforo`, `requisito`, `barra` y `gates` (los 8 nombres por código G0–G7, sin cambiar `etapas.ts`). Siguen el glosario obligatorio del prompt. Hoy tienen **41 claves** cada uno; las áreas `cliente`, `gestor`, `admin`, `chat`, `errores` y `reportes` no existen todavía.
- **Helpers** en `lib/i18n/index.ts` (`normalizarIdioma`, `formatoFechaLarga` — «Monday, November 30, 2026 at 6:54 PM» en inglés, siempre en hora de Hermosillo — y `formatoFechaCorta`, `11/30/2026` en inglés), `lib/i18n/servidor.ts` (`getIdioma()` y `getT()`, leen la cookie) y `components/useT.ts` (`useT()` para componentes de cliente).
- **Un solo idioma**: `components/prefs.tsx` solo suma la cookie `conecta-idioma` en `apply()` (`Path=/`, `SameSite=Lax`, un año, no `HttpOnly`); el modo oscuro y el del login no cambian. Lo elegido en el login queda en `conecta-prefs` y en la cookie.
- **`app/layout.tsx`**: `<html lang>` sale de la cookie (por defecto y ante cualquier valor inválido, `es`). Leer la cookie en el layout obliga a marcarlo `export const instant = false`, por lo que las páginas que antes eran estáticas ahora se generan por petición (todas las rutas ya figuraban como dinámicas salvo las páginas públicas, que son ligeras).
- Ninguna pantalla cambia de aspecto ni de texto: sin cookie todo sigue exactamente en español.

## Qué se hizo (I1b · cliente)

Commit `f485eb7`. Solo el cliente, sin botón EN/ES (el idioma se elige con la cookie `conecta-idioma`).

- Traducidos con `useT()`: inicio del cliente (metas, «Día N de M días hábiles», semáforo, etapas, pendientes, notificaciones), formatos y documentos (también la versión demo `FormatosCFE`), captura de datos F-01/F-04, mensajes y selector, chat del expediente, aviso de respuesta de IDC, alerta de vigencia del oficio y aviso opcional de MFA.
- El catálogo de requisitos (R01–R11, U01–U17) se traduce **por código** sin tocar la base; la prueba lo compara con el seed.
- `content/dudas-frecuentes.en.json`: las mismas 6 preguntas, sin marcas `[CONFIRMAR]`.
- Aviso de privacidad: sigue en español dentro de un bloque `lang="es"`; en inglés se muestra encima la nota de revisión legal.
- `PrefsProvider` recibe el idioma inicial desde la cookie, así que el HTML que envía el servidor ya sale en inglés (la prueba lo verifica con la respuesta cruda).
- Corrección encontrada por la prueba: `detalleSemaforo` no reconocía «1 día hábil de atraso».
- Diccionarios: **238 claves** por idioma (antes 41).

Pruebas: I1 23 → 47 ✅; `supervisor-m1-tema` (63 → 64) acepta ahora los cambios de `prefs.tsx` del idioma inicial. Regresión completa en copia aislada, sin `.env.local`: **1,558 ✅ / 0 ❌ en 46 suites** (logs `regresion-i1b-2.log`; el intento previo, con 1 ❌ en M1 por la comprobación de `prefs.tsx`, se descartó por ser error de prueba).

Quedan en español en I1b, a propósito o pendientes: las descripciones de los requisitos que vienen de la base («Vigente; a nombre del titular»), los errores que devuelve la API, el contenido de la demo (`data/mock.ts`), el aviso de privacidad y todo lo que escriben las personas. Además, la barra y el menú (AppShell) siguen en español hasta I1d. En la tabla de documentos a 390 px la página ya se desbordaba en español (476 px); en inglés queda en 481 px (diferencia de 5 px); no se rediseñó.
## Pruebas (I1a)

- Nueva `tests/e2e/supervisor-i1-ingles.mjs` (23 ✅), registrada en `isolated.mjs` (puerto 3229): diccionarios con las mismas claves y sin valores vacíos; glosario; nombres de Gate por código contra `etapas.ts`; fechas largas y cortas; idioma desconocido → español; el HTML del servidor trae `lang="en"` con la cookie (respuesta cruda, no solo el DOM) y `lang="es"` sin ella o con una inválida; en el navegador, guardar English en el login escribe la cookie y `conecta-prefs.lang`, el login se ve en inglés al recargar y volver a Español actualiza la cookie; diseño intacto (`globals.css`, `ui.tsx`, `AuthShell.tsx`), `prefs.tsx` y `layout.tsx` con solo los cambios permitidos. También comprueba que **aún no existe** el botón EN/ES.
- `supervisor-m1-tema.mjs` (63 → 64 ✅): `prefs.tsx` ya no está en la lista de archivos que no pueden cambiar; ahora una comprobación aparte exige que solo sume la cookie. Es un ajuste esperado por el prompt.
- D1c y las demás suites no cambian: la regla «ningún botón de idioma» sigue vigente porque el botón no existe todavía. Cuando se monte el botón (I1d), D1c y M1 deberán exigir exactamente uno a ≥ 640 px.

## Verificación

Lint, `tsc`, `plantillas:check`, build local y build demo en exit 0. Regresión completa en copia aislada sin `.env.local` (`npm run test:e2e:isolated`, con build local previo):

**1,534 ✅ / 0 ❌ en 46 suites con conteo.** I1 23, E2 57, demo 26, E1E8 65, M1 64, S1S2 47, E7 29, D1c 25, B3 20, migración 017 10, chat 61.

Intentos descartados (logs `regresion-intento1-m1.log` y `regresion-intento2-sin-build-local.log`): el 1.º falló solo en la comprobación M1 de `prefs.tsx` (ajustada arriba) y el 2.º se ejecutó sin recompilar el build local tras el build demo (50 fallos de «APP_MODE=local no coincide»). Errores de prueba y de procedimiento, no del código.

## Capturas

**67–70 quedan pendientes explícitas**: dependen de pantallas traducidas (gestor, cliente, admin y celular con el menú de iniciales), que no existen sin I1b–I1d.

## Pendiente

- **I1c** (gestor) e **I1d** (admin y pantallas comunes): pantallas y componentes (~450 KB de TSX) con texto en español dentro del código; el catálogo de requisitos R01…, `content/dudas-frecuentes.json`, los encabezados del CSV de E2, los avisos de S1 + S2 y las páginas de error de E7.
- **Botón EN/ES** en el último commit (≥ 640 px junto a la luna; en celular dentro del menú de iniciales), ajustando D1c y M1.
- No se traducen, por diseño: lo que escriben las personas, el aviso de privacidad (en inglés solo con la nota de revisión legal), los formatos CFE y los PDF, los correos y las notificaciones guardadas.
- Revisión del supervisor.
