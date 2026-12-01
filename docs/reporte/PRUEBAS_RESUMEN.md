# 10. Resumen de pruebas

## Actualización B3

La cifra anterior de B3 se invalida: incluía comprobaciones simuladas y una prueba de migración que no partía del esquema 016. En una copia limpia de la corrección `369ed93` con `npm ci`, lint, TypeScript, plantillas y builds local/demo pasaron. La regresión completa terminó con **1,237 ✅ / 0 ❌** en 40 suites con conteo; B3 obtuvo **17 ✅ / 0 ❌**, migración 017 **10 ✅ / 0 ❌**, demo con SQLite bloqueado **17 ✅ / 0 ❌** y la corrida G0–G7 **228 ✅ / 0 ❌**. Una primera corrida falló en B3 por el orden de los builds y se repitió completa tras corregirlo. Las capturas 49–52 ya están generadas con datos ficticios; B3 sigue pendiente de revisión.

En la revalidación del cierre visual, con `npm ci --offline` y copia sin `.env.local`, la primera regresión obtuvo **1,236 ✅ / 1 ❌**: falló una comparación de contadores D1c. D1c aislada pasó **25 ✅ / 0 ❌** y una segunda regresión completa, sin cambios de código, obtuvo **1,237 ✅ / 0 ❌**; no se determinó la causa del fallo inicial. Lint, TypeScript, plantillas y builds local/demo también pasaron.

No se ejecutó `:3140`, no se migró la base real, no se leyó el `.env.local` real, no hubo llamadas reales a Zoho/Resend, push, merge ni despliegue.

## I1-fix — selector de idioma

En `C:\Users\DELL\.copilot\wt-q`, sin `.env.local`, se validó el código que quedó en `e269d65`: lint, TypeScript, plantillas y builds local y demo con exit 0. Lint conserva una advertencia preexistente. `npm run test:e2e:isolated` terminó con **1,590 ✅ / 0 ❌ en 46 suites con conteo**: I1 **77**, D1c **27**, M1 **64**, E1E8 **65**, E2 **57**, B3 **20**, migración 017 **10** y demo **26**, todos sin fallos.

Una primera ejecución focalizada de D1c, en paralelo con I1, falló en una comprobación de contadores; la repetición serial y la regresión completa pasaron, sin causa determinada. Se renovaron las capturas 67–70 con datos ficticios. El detalle de escenarios, hashes y la observación de traducción de Gate 8 está en [`PASO_I1.md`](../reportes/PASO_I1.md). El supervisor aprobó las traducciones, pero I1-fix queda pendiente de revisión; no se integró.

## Cierre I1

En la copia aislada `C:\Users\DELL\.copilot\wt-q`, rama `paso-i1-ingles`, sin `.env.local`, el build local, lint, TypeScript y plantillas terminaron con exit 0. Lint conserva una advertencia preexistente en `components/AltaProyecto.tsx`. `npm run test:e2e:isolated` completó las **46 suites con conteo: 1,583 ✅ / 0 ❌**, incluida la compilación demo. Resultados principales: I1 **72 ✅**, B3 **20 ✅**, migración 017 **10 ✅**, M1 **64 ✅**, D1c **25 ✅**, A6 **26 ✅**, A7 **40 ✅** y demo **26 ✅**, todos sin fallos. Las capturas 67–70 se regeneraron con datos ficticios; dimensiones y SHA-256 constan en `PASO_I1.md`. Commit de código local: `6006001`.

No se usó `:3140`, la base real, `.env.local` ni servicios externos; no hubo push, merge ni despliegue. I1 queda pendiente de revisión del supervisor.

## Actualización D1c

Validación completa en una copia aislada de la rama `paso-d1c`, basada en `desarrollo` (`a39b536`), con `npm ci`: lint, TypeScript, revisión de plantillas, builds de producción local y demo, y regresión completa pasaron. La regresión sumó **1,208 ✅ / 0 ❌** en 38 suites con conteo; D1c obtuvo **25 ✅ / 0 ❌** y la suite demo **15 ✅ / 0 ❌**. La suite D1c en modo captura obtuvo **27 ✅ / 0 ❌**. `npm run capturas` verificó 36 PNG; se renovaron las capturas existentes donde aparece la barra superior y se añadieron las imágenes 45–48. Las pruebas usaron datos ficticios; no se tocó `:3140`, la base real ni `.env.local`, y no hubo push, merge ni despliegue. Pendiente de revisión del supervisor.

## Actualización D1

En una copia aislada con `npm ci`, la regresión completa pasó **1,137 ✅ / 0 ❌** en 36 suites con conteo; D1 local obtuvo **30 ✅ / 0 ❌** y la migración 016 **8 ✅ / 0 ❌**. Lint, TypeScript, plantillas y builds local y demo pasaron. La prueba demo independiente pasó **8 ✅ / 0 ❌** con SQLite bloqueado; usa almacenamiento aislado por navegador y las rutas de chat del servidor responden 404, excepción autorizada. `npm run capturas` verificó 31 PNG: 23 base, dos de A10b, dos de A13 y cuatro de D1. Solo las imágenes nuevas 40–43 se incorporaron a la rama, con datos ficticios. El paso espera revisión del supervisor.

## Actualización D1b

Tras los ajustes visuales solicitados por el supervisor, lint, TypeScript, plantillas y los builds de producción local y demo pasaron. La regresión aislada completa obtuvo **1,177 ✅ / 0 ❌** en 37 suites con conteo; `supervisor-d1-chat` obtuvo **61 ✅ / 0 ❌** y `supervisor-d1-demo` **9 ✅ / 0 ❌**. La suite del chat, en modo de captura, verificó el margen lateral de 10 px en escritorio y móvil, que las FAQ comiencen plegadas y las seis preguntas con respuestas plegables. Se renovaron las capturas 40, 42 y 43; la 43 mide 390 × 844. Sin push, merge, despliegue, migración real ni acciones sobre `:3140` o `.env.local`. Pendiente de revisión del supervisor.

## Actualización A12

Validación en una copia aislada sin `.env.local`, con `npm ci`, lint, TypeScript, revisión de plantillas, build local y regresión completa: **1,098 ✅ / 0 ❌**, sumando exclusivamente las 34 líneas de suites con conteo. A12: **18 ✅ / 0 ❌**; migración 015: **3 ✅ / 0 ❌**. La suite A12 usa únicamente el simulador local, comprueba los permisos, el consentimiento, la lista blanca, los cambios y la baja/reactivación del contacto, la consolidación, el límite de API, el aislamiento de errores y el modo demo. El tráfico externo quedó bloqueado.

## Validación anterior: A11

Validación de A11 en una copia aislada de la rama local `paso-a11`, basada en `desarrollo` (`23deb80`), pendiente de revisión y sin push ni merge. Se ejecutaron `npm ci`, lint, TypeScript, revisión de plantillas, build local y la regresión completa. La copia no contiene `.env.local`.

La regresión levanta la aplicación en una instancia y puerto de prueba, crea un `LOCAL_DATA_DIR` temporal y lo elimina al finalizar. Fuerza los transportes de archivo y credenciales externas vacías; la prueba A11 usa un simulador local y bloquea todo egreso externo durante la ejecución. Ninguna suite envía correo real ni llama a Zoho real.

| Comprobación | Resultado |
|---|---:|
| `npm run lint` | ✅ |
| `npx tsc --noEmit` | ✅ |
| `npm run plantillas:check` | ✅ 5 plantillas DOCX y F-01 PDF |
| `npm run build` en modo local | ✅ |
| `npm run test:e2e:isolated` | ✅ 31 suites con conteo: **1039 ✅ / 0 ❌** |
| `npm run capturas` | ✅ 257 comprobaciones base + 15 A10b: **272 ✅ / 0 ❌**; 25 capturas verificadas. A11 genera y verifica las Imágenes 34–35 en su e2e. |

## Desglose de suites con conteo

| Suite | ✅ | ❌ |
|---|---:|---:|
| `migration-010-with-data` | 4 | 0 |
| `migration-011-with-data` | 3 | 0 |
| `migration-012-with-data` | 3 | 0 |
| `migration-014-with-data` | 4 | 0 |
| `supervisor-a0-runner` | 8 | 0 |
| `supervisor-pasos-1-4` | 94 | 0 |
| `supervisor-documentos` | 36 | 0 |
| `supervisor-paso6` | 13 | 0 |
| `supervisor-gestores` | 27 | 0 |
| `supervisor-flujo-g0-g2` | 37 | 0 |
| `supervisor-a1-firma-ui` | 18 | 0 |
| `supervisor-a3` | 13 | 0 |
| `supervisor-paso7` | 6 | 0 |
| `supervisor-flujo-g3-g7` | 68 | 0 |
| `corrida-ui-g0-g7` | 228 | 0 |
| `supervisor-seguridad-aislado` | 10 | 0 |
| `supervisor-seguridad-ataque` | 38 | 0 |
| `supervisor-origen-8d` | 36 | 0 |
| `supervisor-a4` | 126 | 0 |
| `supervisor-zoho-api` | 54 | 0 |
| `supervisor-mfa-rotacion` | 10 | 0 |
| `supervisor-a9-aviso` | 16 | 0 |
| `supervisor-a8-admin` | 26 | 0 |
| `supervisor-a8b-recuperacion` | 19 | 0 |
| `supervisor-a6-cuentas` | 26 | 0 |
| `supervisor-a10b-cuentas` | 15 | 0 |
| `supervisor-a10-integraciones` | 31 | 0 |
| `supervisor-a7-admin` | 38 | 0 |
| `supervisor-a5-demo` | 10 | 0 |
| `supervisor-a5-zoho` | 5 | 0 |
| `supervisor-a11-zoho-usuarios` | 17 | 0 |
| **Total de suites con conteo** | **1039** | **0** |

`regresiones-pr1`, `migration-004-with-data`, `db-migrate` y `db-seed` también terminaron con exit 0, pero no imprimen contador propio. La regresión incluye la recuperación de Cliente del paso 8d (`supervisor-seguridad-ataque` y `supervisor-origen-8d`), así como las pruebas A8b de recuperación por código.

`regresiones-pr1` cubre fechas de calendario, niveles de alerta y traducción de Gates. También verifica los estados “Cargando…” y “No se pudo cargar el avance”; “Reintentar” forma parte de la interfaz de revisión.

La suite A10 verifica la rotación con `.env.local` ficticio, los scopes OAuth ausentes e incompletos, las advertencias tras desconectar/limpiar credenciales del servidor y que la captura de Almacenamiento muestre totales coincidentes. A10b verifica que reactivar un administrador requiera OneAuth y respete el límite transaccional de tres, que el CSV use fecha/hora de Hermosillo y que la explicación de cambio de rol aparezca en la vista. A11 comprueba migración 014, alta/baja por outbox, asignación de tareas, bloqueo de egreso externo y modo demo; sus Imágenes 34–35 muestran el interruptor/permisos y el estado de sincronización del Gestor, a 1366 × 768.

## Capturas

`npm run capturas` recorrió escenarios ficticios y verificó 25 imágenes, incluidos los menús actuales “Auditoría” y “Mi seguridad”; A10 añade las capturas 30–31, A10b las Imágenes 32–33 y A11 las Imágenes 34–35. La revisión confirmó que las imágenes A11 usan cuentas ficticias, muestran los correos enmascarados y no contienen secretos ni enlaces de contraseña. La captura A8b de recuperación se copió al reporte con el código oculto, por ser una credencial temporal generada durante la prueba. La imagen 06 se actualizó y es distinta de 22b.

## Interpretación

Estas pruebas verifican reglas y flujos con datos ficticios; no miden el desempeño de un piloto ni demuestran el cumplimiento de metas de operación. La consulta de expediente sí se registra en auditoría sin guardar contenido, lo cual permite medir la meta de consulta menor a cinco minutos durante un ensayo real.

## M1 — Modo oscuro

`supervisor-m1-tema.mjs` verifica que el modo claro conserve sus colores (con y sin sistema operativo en oscuro), los controles de tema e idioma por perfil, el cambio sin recargar, la persistencia, el almacenamiento bloqueado, que el login no cambie, la ausencia de fondos blancos y el contraste (≥ 4.5:1; 3:1 en texto grande) en las pantallas, menús y chat, el QR en blanco y la ausencia de scroll horizontal a 390 px. En móvil el selector de idioma está en el menú de iniciales; en escritorio está en la barra. `supervisor-d1c-barra.mjs` y `supervisor-d1-demo.mjs` también cubren estos controles; la demo sigue sin consultar SQLite.

## E7 — Páginas de error propias

`supervisor-e7-errores.mjs` verifica que `/no-existe`, `/gestor/no-existe` (con sesión de gestor) y `/portal/x/y` respondan 404 con «No encontramos esta página», título «Página no encontrada · Conecta Ágil», un botón «Volver al inicio» hacia `/` y sin texto en inglés de Next; el marco (barra `#0d1f33` con logo y sin botones, Panel de 560 px como máximo sobre `#dbe8f5`); que `/api/no-existe` responda JSON y nunca HTML; que `/prueba-error` con `E2E_PROBAR_ERRORES=1` muestre «Algo salió mal» con «Intentar de nuevo» y «Volver al inicio», sin el texto del error lanzado ni la pila y con el «Código de referencia»; que sin la variable sea un 404 real; que no haya scroll horizontal a 390 px y que `globals.css`, `layout.tsx`, `AuthShell`, `ui` y `AppShell` no cambien respecto de `c01d6eb`. `supervisor-d1-demo.mjs` suma la comprobación del 404 en modo demo. Capturas 57–58.

## S1 + S2 — Contacto, horario y aviso de respuesta

`supervisor-s1s2-contacto.mjs` (47 ✅; 48 con capturas) verifica con funciones puras el horario de Hermosillo (UTC-7, sin horario de verano), los días inhábiles, el «abre mañana / el lunes / el jueves» y que los datos inválidos se traten como vacíos; que `/api/contacto` responda público con `Cache-Control` de 60 s; que con el archivo vacío (el que se commitea) no aparezca ningún contacto, línea de horario ni aviso; que con datos ficticios el pie, Ayuda, el login, el registro y la recuperación muestren teléfono (`tel:`), WhatsApp (`wa.me`, otra pestaña, `noopener noreferrer`), correo (`mailto:`) y horario; que solo el cliente vea «Te respondemos en menos de N horas hábiles» y el aviso de fuera de horario sin bloquear el envío; contraste ≥ 4.5:1 y sin fondos blancos en oscuro; sin scroll horizontal a 390 px y que `globals.css`, `ui.tsx` y `AuthShell` (salvo el pie) no cambien. `supervisor-d1-demo.mjs` suma `/api/contacto` en demo y `supervisor-m1-tema.mjs` una comprobación del diff de `AuthShell`. Capturas 59–60.

## E1 + E8 — Listas de expedientes y clientes, y buscador del gestor

`supervisor-e1e8-listas.mjs` (65 ✅; 66 con capturas) crea 3 gestores, 5 clientes y 10 expedientes ficticios (los expedientes se dan de alta por la API del gestor; solo los plazos y estados se ajustan por SQL) y verifica: que cliente y admin no abran `/gestor/expedientes`, `/gestor/clientes` ni `/api/gestor/buscar` (403); atrasados primero, resumen de conteos, «Día N de M» y semáforo; cada filtro (Gate, semáforo, responsable, «Mis expedientes», MT/BT, texto) y su combinación, que sobrevivan a recargar y que «Quitar filtros» limpie también los campos; que el enlace abra la revisión correcta y que «Día N de M» coincida con ella; que «Clientes» no muestre ni envíe correos ni teléfonos; el buscador (parcial, folio exacto + Enter, ↑↓/Enter/Esc, Enter sin elegir, máximo 8, sin `email`/`telefono`, `no-store`, y que `'`, `%`, `_`, `\` no rompan ni devuelvan todo); oscuro (sin blancos, contraste ≥ 4.5:1); 390 × 844 sin scroll horizontal, tarjetas completas y sin buscador en la barra; y que `globals.css` y `ui.tsx` no cambien y `AppShell` solo agregue el buscador y dos enlaces. `supervisor-d1-demo.mjs` suma 3 comprobaciones (buscador, «Expedientes» y «Clientes» en demo sin SQLite). Capturas 61–64.

## E2 — Reportes del gestor

supervisor-e2-reportes.mjs (57 ✅; 58 con capturas) crea expedientes por la API del gestor, ajusta fechas y estados por SQL (con un día inhábil) y compara con cálculos a mano: que cliente y admin reciban 403 (página y CSV), resumen, expedientes por Gate, tiempo por Gate (promedio, máximo, plazo y marca de excedido), retrasos, total contra la meta de 22, filtros (periodo, responsable, «mis», MT/BT) y su URL, CSV (BOM, CRLF, 11 columnas, sin correos ni teléfonos, ' ante fórmulas, auditoría), vista de impresión (sin barra, menú, chat, filtros ni botones; colores claros desde oscuro), 390 × 844 sin scroll horizontal y diseño intacto. supervisor-d1-demo.mjs suma 2 comprobaciones (reportes y CSV en demo sin SQLite). Regresión completa: 1,510 ✅ / 0 ❌ en 45 suites. Capturas 65–66.
