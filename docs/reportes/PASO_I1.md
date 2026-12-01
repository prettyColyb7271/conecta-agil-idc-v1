# Paso I1 — Inglés en la app (I1a–I1d)

## Estado

**I1a, I1b, I1c e I1d están implementados en la rama local `paso-i1-ingles`, en la copia aislada `C:\Users\DELL\.copilot\wt-q`. El supervisor aprobó las traducciones y el arreglo del botón; I1-fix2 queda pendiente de revisión antes de integrar.** Sin push, merge, Vercel, `:3140`, base real ni `.env.local`. Sin migración ni dependencias nuevas.

Commits locales: `f485eb7`/`1a007b9` (I1b), `e77f20f`, `5a98084`, `8e1401e`, `f1e904d`, `a222939` (I1c), `783d531` (I1d), `6006001` (selector inicial) y `e269d65` (código, pruebas y capturas I1-fix).

## Qué se hizo (I1a)

- **Diccionarios** `lib/i18n/es.ts` y `lib/i18n/en.ts` con las mismas claves (en `en` está tipado contra `es`, así que `tsc` falla si falta una). En I1a se hicieron `comun`, `glosario`, `semaforo`, `requisito`, `barra` y `gates` (los 8 nombres por código G0–G7, sin cambiar `etapas.ts`), con **41 claves** por idioma. Las áreas restantes se añadieron en las partes siguientes.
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
- **Móvil:** tras I1-fix el selector está en el menú de iniciales y los controles conservan 36 × 36 px; la fecha corta y la hora permanecen visibles a 390 × 844 para cliente, gestor y admin.
- Se excluyen intencionalmente contenido de usuarios, errores originados por APIs, avisos legales y datos de requisitos almacenados en español. FX1 (tabla de formatos CFE a 390 px) queda para otro paso.

## Pruebas de cierre anteriores al I1-fix

- `supervisor-i1-ingles.mjs`: **72 ✅ / 0 ❌**; alternancia ES↔EN en cliente, gestor y admin, conservación del tema, cookie, `<html lang>`, contenido traducido, fecha móvil y fechas ISO de calendario en ambos idiomas.
- `supervisor-m1-tema.mjs`: **64 ✅ / 0 ❌**.
- `supervisor-d1c-barra.mjs`: **25 ✅ / 0 ❌**.
- `npm run test:e2e:isolated`, en la copia `wt-q` sin `.env.local`: **1,583 ✅ / 0 ❌ en 46 suites con conteo**. B3 **20 ✅ / 0 ❌**, migración 017 **10 ✅ / 0 ❌**, A6 **26 ✅ / 0 ❌**, A7 **40 ✅ / 0 ❌** y demo **26 ✅ / 0 ❌**. Build demo incluido; registro íntegro en los archivos de sesión.
- `npm run lint`: exit 0, con una advertencia preexistente en `components/AltaProyecto.tsx`; `npx tsc --noEmit`: exit 0; `npm run plantillas:check`: 5 DOCX y F-01 PDF válidos; build local con `APP_MODE=local` y `NEXT_PUBLIC_MODO=local`: exit 0.
- Hash final del commit local de I1 (selector, pruebas y capturas): `6006001`.

## Capturas

Actualizadas por I1-fix con datos ficticios: 67 gestor, 68 cliente con chat, 69 configuración de plazos del admin y 70 menú móvil 390 × 844. El índice está en [`INDICE_REPORTE_FINAL.md`](../reporte/INDICE_REPORTE_FINAL.md).

| Captura | Dimensiones | SHA-256 |
|---|---:|---|
| 67 · Gestor | 1366 × 768 | `1233E3690AB595A66C7846E6A71B04824701649F3E9F70497A1A237FDD7D4AAB` |
| 68 · Cliente y chat | 1366 × 768 | `B6F57E3C03F1F26CBEB8A1677D320BF53164E44A8EA6C1D992A80DFAD20F411C` |
| 69 · Plazos del admin | 1366 × 768 | `38B7FBC2DB46B18C564A271B9E7FEF2F8D881ACA97637FF3E20B8F12DCE786B3` |
| 70 · Menú móvil | 390 × 844 | `B47B338BF22EEDB5868A20E349C177AD2353538BD42623711217B91CA1D05385` |

## I1-fix

- En `< 640 px`, idioma se cambia desde el menú de iniciales («English» / «Español»), incluso antes de vincular OneAuth. En `≥ 640 px`, EN/ES mide 36 × 36 px y está entre tema e iniciales. Se restauraron los iconos y su separación a las clases de `1a007b9`.
- Las guardias I1, M1, E1E8 y E2 comparan las clases literales de AppShell y campana contra `1a007b9`, permitiendo únicamente las dos clases nuevas del selector. La regresión prueba alternancia ES↔EN para cliente, gestor y admin a 390 × 844, en claro y oscuro, sin scroll horizontal; también comprueba 36 px en 640 px y cambio con navegación bloqueada.
- Regla 2 en `wt-q`, sin `.env.local`: lint (exit 0, una advertencia preexistente en `AltaProyecto.tsx`), TypeScript, plantillas, build local y build demo en exit 0. `npm run test:e2e:isolated`: **1,590 ✅ / 0 ❌ en 46 suites con conteo**; I1 **77**, D1c **27**, M1 **64**, E1E8 **65**, E2 **57**, B3 **20**, migración 017 **10** y demo **26**, todos sin fallos.
- Una ejecución focalizada de D1c en paralelo con I1 tuvo un fallo en la comprobación de contadores; su repetición serial dio **27 ✅ / 0 ❌**, igual que la regresión completa. No se determinó la causa del fallo inicial.
- Para las capturas del cliente se usó un expediente ficticio con aviso aceptado; el aviso de privacidad para clientes nuevos sigue pendiente del texto legal. La captura 67 muestra además «Medidor y alta» en Gate 8; no se modificaron las traducciones en este ajuste.
- El tablero externo está en OneDrive y no se modificó por la restricción de no tocar esa carpeta: queda pendiente actualizar allí la fila I1 a 🟡 con el hash `e269d65`.

## I1-fix2

- En el inicio del gestor, los Gates numerados 1–8 se relacionan con las claves G0–G7 mediante `gate - 1`, tanto en el panel como en la tabla de proyectos.
- El buscador en inglés dice «Search case or client» y conserva su ancho de 220 px.
- La prueba I1 comprueba Gate 1 y Gate 8 en el panel y la tabla en español e inglés con datos ficticios; además mide que el texto del buscador cabe en 220 px. La captura 67 anterior a este arreglo se conserva como evidencia histórica y no representa el resultado corregido.
- Regla 2 en `wt-q`, sin `.env.local`: lint (exit 0, una advertencia preexistente en `AltaProyecto.tsx`), TypeScript, plantillas y builds local y demo con exit 0. `npm run test:e2e:isolated`: **1,595 ✅ / 0 ❌ en 46 suites con conteo**; I1 **82**, D1c **27**, M1 **64**, E1E8 **65**, E2 **57**, B3 **20**, migración 017 **10** y demo **26**, todos sin fallos.

## Estado

I1-fix2 queda pendiente de revisión del supervisor; no está integrado. No hubo push, merge, despliegue, uso de `:3140`, acceso a la base real ni servicios externos.
