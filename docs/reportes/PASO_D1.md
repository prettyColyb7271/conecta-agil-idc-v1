# Paso D1 — pendiente de revisión del supervisor

La rama `paso-d1` parte de `desarrollo` en `93410cb`. El avance quedó en `16af54c` (migración y registro), `f1c58a0` (chat local, API y avisos), `902d32f` (navegación, métricas y capturas) y el commit final de demo, pruebas y reporte. No hay integración ni despliegue; falta la aprobación del supervisor.

## Avance

- Se creó la migración 016 con la tabla de mensajes, índice y protecciones contra borrado, reemplazo y cambios distintos a marcar la lectura.
- Se registró la tabla en los tipos, el esquema y el adaptador mock. Se agregó una prueba de migración y se ajustaron expectativas de versión de pruebas existentes.
- La copia A14 indicada estaba limpia en `93410cb`; se retiró esa copia y se borró la rama `paso-a14`, sin tocar las demás copias.
- Se agregó la API local, usando `getExpediente` y la misma visibilidad; el cliente ajeno recibe 404 y el administrador 403. El límite es de 20 mensajes por minuto y usuario.
- La bitácora registra `mensaje_enviado` con la longitud, y `consulta_mensajes` al abrir; no registra el texto. Las notificaciones y correos contienen solo un aviso genérico y el folio, sin el contenido.
- Se añadieron paneles locales, contador, menú, preguntas frecuentes, respuestas rápidas y pendientes por responder. Las preguntas y respuestas están marcadas `[CONFIRMAR con IDC]` en el archivo fuente y necesitan validación.
- El menú coloca «Mensajes» inmediatamente después de «Inicio». En local, el cliente puede elegir expediente en `/portal/mensajes` y el gestor ve en `/gestor/mensajes` la lista sin contenido y accede al panel de revisión. El correo al cliente enlaza al expediente correspondiente.
- La tarjeta administrativa muestra el total de mensajes de los últimos 14 días y expedientes cuyo último mensaje es del cliente y tiene más de 24 horas. Leer un mensaje no equivale a contestarlo. Por autorización de la dueña, la consulta utiliza `expediente_id` exclusivamente dentro del cálculo, además de fecha y rol; no devuelve identificadores, folios, nombres ni contenidos.
- Se generaron y revisaron las capturas ficticias 40–43 en una copia separada: panel del cliente, panel del gestor con respuesta rápida, pendientes y cliente móvil a 390 × 844. Solo esas cuatro imágenes nuevas se copiaron a la rama; las imágenes anteriores permanecen intactas.
- El polling se suspende con la pestaña oculta, se reanuda al volver y actualiza las marcas de lectura. El fallo de un correo no bloquea el guardado y se registra sin contenido.

## Excepción de demo autorizada

La dueña autorizó que la conversación ficticia viva en `localStorage` del navegador en lugar de implementar las rutas mock del servidor previstas originalmente. Se precarga un ejemplo; cliente y gestor ven la misma conversación al cambiar de perfil en el mismo navegador, pero otro navegador tiene su propio ejemplo. El panel muestra «Ejemplo» y «Demo: los mensajes se guardan solo en este navegador». Si la lectura o escritura falla, se muestra el ejemplo en solo lectura sin aparentar que se guardó.

Las rutas de chat y contador del servidor responden 404 en demo, como otras rutas solo-locales. La prueba bloquea la apertura de SQLite y comprueba que no se usa; tampoco se envían correos ni avisos reales. El selector demo es ilustrativo, no una barrera de seguridad. No se debe usar esta demo para información real o confidencial.

## Archivos principales

- Datos y API: `lib/db/migrations/016_mensajes.sql`, `lib/db/schema.ts`, `lib/adapters/mock.ts`, `lib/data/mensajes.ts`, `lib/data/expedientes.ts`, `app/api/expedientes/[id]/mensajes/route.ts` y `app/api/mensajes/no-leidos/route.ts`.
- Interfaz: `components/ChatExpediente.tsx`, `components/MensajesMenu.tsx`, `components/AppShell.tsx`, `app/portal/mensajes/`, `app/gestor/mensajes/`, `components/LocalGestorReview.tsx` y `components/AdminInicio.tsx`.
- Demo y contenido: `lib/demo-mensajes.ts`, `lib/storage.ts`, `lib/session.ts` y `content/dudas-frecuentes.json`.
- Pruebas y documentación: `tests/e2e/migration-016-with-data.mjs`, `tests/e2e/supervisor-d1-chat.mjs`, `tests/e2e/supervisor-d1-demo.mjs`, `tests/e2e/supervisor-a13-indicadores.mjs`, `scripts/capturas.ts`, mapa de pantallas, resumen de pruebas e índice de capturas.

## Validación efectuada

- Corrección posterior a la revisión: el chat del gestor se trasladó al final de la revisión, después de «Plantillas Word IDC», conservando el acceso «Ir» de pendientes. La prueba D1 comprueba el orden y que «Ir» seleccione otro expediente, muestre su conversación y desplace la vista al chat. En copia aislada y puerto alternativo: **32 ✅ / 0 ❌**; se actualizó únicamente la captura 41 con datos ficticios. Lint, tipos, plantillas, builds local y demo y la regresión completa también pasaron con esta corrección.
- En copia aislada con `npm ci`: lint, `npx --no-install tsc --noEmit`, `plantillas:check` y builds local y demo: ✅.
- Regresión completa local tras la corrección: **1,139 ✅ / 0 ❌**, sumando exclusivamente 36 suites con contador. D1 local: **32 ✅ / 0 ❌**; migración 016: **8 ✅ / 0 ❌**. Las cuatro suites sin contador también terminaron con exit 0.
- Demo D1, ejecutada por separado con build demo: **8 ✅ / 0 ❌**. La prueba comprueba previamente que su bloqueo de SQLite detecta una apertura y después verifica que la demo no lo invoca.
- `npm run capturas` en copia separada: 257 comprobaciones base, 15 A10b, 33 A13 y 30 D1, todas exitosas; verificó 31 PNG de esa corrida.
- `npm ci` informó siete vulnerabilidades moderadas en el árbol de dependencias existente; no se cambiaron dependencias ni se aplicó `npm audit fix` en este paso.
- La comparación con `93410cb` de `globals.css`, `layout.tsx`, `AuthShell.tsx` y `ui.tsx` está vacía. En capturas solo se añadieron las cuatro imágenes nuevas; no se modificaron las existentes. Se revisaron visualmente las cuatro nuevas.

| Suite con conteo | ✅ | ❌ |
|---|---:|---:|
| Migraciones 010 / 011 / 012 / 014 / 015 / 016 | 4 / 3 / 3 / 4 / 3 / 8 | 0 |
| `supervisor-d1-chat` | 32 | 0 |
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
| `supervisor-a4` | 127 | 0 |
| `supervisor-zoho-api` | 57 | 0 |
| `supervisor-mfa-rotacion` | 10 | 0 |
| `supervisor-a9-aviso` | 16 | 0 |
| `supervisor-a8-admin` | 26 | 0 |
| `supervisor-a8b-recuperacion` | 19 | 0 |
| `supervisor-a6-cuentas` | 26 | 0 |
| `supervisor-a10b-cuentas` | 15 | 0 |
| `supervisor-a10-integraciones` | 31 | 0 |
| `supervisor-a13-indicadores` | 33 | 0 |
| `supervisor-a7-admin` | 40 | 0 |
| `supervisor-a5-demo` | 10 | 0 |
| `supervisor-a5-zoho` | 5 | 0 |
| `supervisor-a12-zoho-crm` | 18 | 0 |
| `supervisor-a11-zoho-usuarios` | 17 | 0 |
| **Total regresión** | **1,139** | **0** |
| `supervisor-d1-demo` (ejecución independiente) | 8 | 0 |

`regresiones-pr1`, `migration-004-with-data`, `db-migrate` y `db-seed` terminaron con exit 0 sin contador. La semilla se ejecutó exclusivamente dentro de los datos temporales de la regresión aislada.

## Excepción de diseño autorizada

La dueña autorizó únicamente el cambio mínimo de navegación de `AppShell` necesario para agregar el acceso al chat como icono en el panel izquierdo, sin rediseñar ni alterar opciones existentes. El diff de `AppShell` contiene solo la importación y la inserción del acceso, su contador y su icono; las opciones anteriores y sus estilos no se cambiaron. Las pantallas de chat y la tarjeta de métricas son las adiciones pedidas, no un rediseño.

## Aviso de privacidad: propuesta pendiente

El aviso actual no menciona expresamente los mensajes del expediente. Propuesta, sin cambiar `AVISO_VERSION`: «IDC conserva los mensajes intercambiados sobre tu expediente como parte de la atención y seguimiento de tu trámite. [CONFIRMAR con IDC]». IDC y su asesor legal deben revisar el texto y decidir si requiere una nueva versión.

## Pendientes

- Validar con IDC el texto de preguntas frecuentes y respuestas rápidas marcado `[CONFIRMAR con IDC]`, y revisar con IDC y su asesor legal la propuesta de privacidad.
- Esperar «Aprobado por supervisor: Paso D1» y el OK de la dueña antes de respaldar, migrar la base real o actuar sobre `:3140`. La fecha límite para entrar a la presentación es el lunes 30 de noviembre a las 22:00.
- No se ha aplicado la migración a la base real ni se ha tocado `:3140`. No hubo push, merge ni despliegue.
