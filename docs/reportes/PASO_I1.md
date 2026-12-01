# Paso I1 — Inglés en la app (I1a–I1d)

## Estado

**I1a, I1b, I1c e I1d están implementados en la rama local `paso-i1-ingles`, en la copia aislada `C:\Users\DELL\.copilot\wt-q`. El botón EN/ES se habilitó solo al completar las traducciones. I1 sigue pendiente de revisión del supervisor y no está aprobado ni integrado.** Sin push, merge, Vercel, `:3140`, base real ni `.env.local`. Sin migración ni dependencias nuevas.

Commits locales: `f485eb7`/`1a007b9` (I1b), `e77f20f`, `5a98084`, `8e1401e`, `f1e904d`, `a222939` (I1c), `783d531` (I1d) y el commit final del selector, la cobertura y las capturas: **pendiente de crear**.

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

Validación histórica de I1b: suite I1 47 ✅ y regresión de aquella etapa **1,558 ✅ / 0 ❌ en 46 suites**. El resultado actual de cierre se registra abajo; no sustituirlo por los conteos de etapas previas.

## I1c, I1d y selector final

- **I1c (Gestor):** diccionario y AppShell; inicio y listas; revisión local; reportes y exportación CSV/PDF, en bloques con commits separados.
- **I1d (admin y comunes):** administración, seguridad/MFA, cuenta, almacenamiento, auditoría, integraciones y errores; fechas administrativas localizadas. Las fechas ISO de calendario se formatean en UTC para no retroceder un día en Hermosillo.
- **EN/ES:** se muestra en perfiles autenticados una vez terminadas las traducciones. Cambia la cookie `conecta-idioma` y `conecta-prefs.lang`, conserva el tema, y refresca las vistas de servidor. El login mantiene sus propias preferencias y no muestra el selector de la barra.
- **Móvil:** controles compactos bajo 640 px para evitar desbordamiento; la fecha corta y la hora permanecen visibles a 390 × 844 para cliente, gestor y admin.
- Se excluyen intencionalmente contenido de usuarios, errores originados por APIs, avisos legales y datos de requisitos almacenados en español. FX1 (tabla de formatos CFE a 390 px) queda para otro paso.

## Pruebas finales

- `supervisor-i1-ingles.mjs`: **72 ✅ / 0 ❌**; alternancia ES↔EN en cliente, gestor y admin, conservación del tema, cookie, `<html lang>`, contenido traducido, fecha móvil y fechas ISO de calendario en ambos idiomas.
- `supervisor-m1-tema.mjs`: **64 ✅ / 0 ❌**.
- `supervisor-d1c-barra.mjs`: **25 ✅ / 0 ❌**.
- `npm run test:e2e:isolated`, en la copia `wt-q` sin `.env.local`: **1,583 ✅ / 0 ❌ en 46 suites con conteo**. B3 **20 ✅ / 0 ❌**, migración 017 **10 ✅ / 0 ❌**, A6 **26 ✅ / 0 ❌**, A7 **40 ✅ / 0 ❌** y demo **26 ✅ / 0 ❌**. Build demo incluido; registro íntegro en los archivos de sesión.
- `npm run lint`: exit 0, con una advertencia preexistente en `components/AltaProyecto.tsx`; `npx tsc --noEmit`: exit 0; `npm run plantillas:check`: 5 DOCX y F-01 PDF válidos; build local con `APP_MODE=local` y `NEXT_PUBLIC_MODO=local`: exit 0.
- Hash final del commit local de I1 (selector, pruebas y capturas): `6006001`.

## Capturas

Generadas con datos ficticios y verificadas como PNG: 67 cliente, 68 reportes del gestor, 69 admin y 70 portal móvil 390 × 844. El índice está en [`INDICE_REPORTE_FINAL.md`](../reporte/INDICE_REPORTE_FINAL.md).

| Captura | Dimensiones | SHA-256 |
|---|---:|---|
| 67 · Cliente | 1366 × 768 | `F8E3D59016AF05FA817DFF9E345D105097EC72CA7E371B828B5B9FDC29F732AF` |
| 68 · Reportes del gestor | 1366 × 768 | `953DCF8FB1EABC9D3E2D8AE592CC92E5B24F9A1E69324C261BEDCE31D9DD6C75` |
| 69 · Admin | 1366 × 768 | `624FD9EF65232EFA6EAB2D1A38DEED0D33F0E2578E39CBD5F56D5A6F19A52F0D` |
| 70 · Portal móvil | 390 × 844 | `FBC32C4E8503B6CE507D5D4C3C6417FBA6A2DBE768FDB68CFACFFE83B442D4B3` |

## Estado

I1 queda pendiente exclusivamente de revisión del supervisor. No hubo push, merge, despliegue, uso de `:3140`, acceso a la base real ni servicios externos.
