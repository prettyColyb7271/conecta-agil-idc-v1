# Paso D1b — Chat flotante

## Estado

Implementación local en La rama `paso-d1b`, basada en `2122e37`, contiene la implementación inicial (`dfd1985`) y los ajustes visuales solicitados por el supervisor el 29 nov. La revisión queda pendiente de aprobación. El hash de los ajustes se registra en la fila 12a del tablero al cerrar el trabajo. No hubo push, merge ni despliegue.

## Cambios

- Se agregó el botón flotante con contador compartido con el menú y una ventana de chat persistente entre pantallas.
- El Cliente puede entrar directamente a su único expediente o elegir entre sus expedientes; el Gestor IDC puede buscar conversaciones por cliente o folio, filtrar «Mis clientes»/«Todos» y ver los tiempos de espera sin contenido de mensajes.
- Se agregó `GET /api/mensajes/conversaciones`, restringida a Gestor IDC, con búsqueda SQL parametrizada y respuestas sin cuerpos de mensajes.
- Se reutilizó el flujo de conversación del D1. Se conserva la lectura, el límite de envío y la confirmación de datos sensibles.
- La conversación flotante ahora tiene 10 px de margen lateral interior en el historial y en el pie, tanto en Cliente como en Gestor IDC.
- Las preguntas frecuentes del Cliente se agrupan en un solo `<details>` plegado dentro del área desplazable; al abrirlo aparecen las seis preguntas y cada respuesta conserva su propio desplegable.
- Se quitaron los paneles «Dudas» del inicio del Cliente y de la revisión del Gestor. Se conserva la vista completa de mensajes y «Ir» en pendientes abre la conversación flotante seleccionada.
- La demo conserva mensajes de ejemplo en el almacenamiento del navegador y no abre SQLite.
- Se renovaron las capturas 40, 42 y 43 para mostrar el margen actualizado y las FAQ agrupadas; la 43 es móvil a 390 × 844. Se conservaron las capturas 41 y 44 ya aprobadas. Se revisó que las capturas históricas fuera del alcance no quedaran modificadas.

## Archivos

- API y datos: `app/api/mensajes/conversaciones/route.ts`, `lib/data/mensajes.ts`, `lib/demo-mensajes.ts`, `lib/mensajes-no-leidos-client.ts`.
- Interfaz: `components/ChatFlotante.tsx`, `components/ChatFlotante.module.css`, `components/ChatExpediente.tsx`, `components/MensajesMenu.tsx`, `components/AppShell.tsx`, `components/LocalGestorReview.tsx`.
- Pantallas: `app/portal/LocalPortal.tsx`, `app/portal/PortalClient.tsx`, `app/gestor/page.tsx`, `app/gestor/mensajes/page.tsx`, `app/gestor/mensajes/DemoConversaciones.tsx`.
- Configuración y pruebas: `next.config.ts`, `scripts/capturas.ts`, `tests/e2e/isolated.mjs`, `tests/e2e/supervisor-d1-chat.mjs`, `tests/e2e/supervisor-d1-demo.mjs`.
- Documentación y evidencia: `docs/reporte/MAPA_PANTALLAS.md`, `docs/reporte/PRUEBAS_RESUMEN.md`, capturas `40–44` y este reporte.

## Validación

- `npm run lint`: ✅
- `npx --no-install tsc --noEmit`: ✅
- `npm run plantillas:check`: ✅
- Builds de producción local y demo: ✅
- `npm run test:e2e:isolated`: **1,177 ✅ / 0 ❌**, en 37 suites con conteo.
- `supervisor-d1-chat`: **61 ✅ / 0 ❌**; comprueba el margen en ambos perfiles, el estado plegado de la sección FAQ y que sus seis preguntas/respuestas sean desplegables.
- `supervisor-d1-demo`: **9 ✅ / 0 ❌**, ejecución independiente.
- `supervisor-d1-chat` en modo de captura: **61 ✅ / 0 ❌**; se regeneraron las imágenes D1b y se verificó el margen en la captura móvil.
- `git diff --check`: ✅

Las capturas 40 y 42 miden 1366 × 768; la 43 mide 390 × 844.

## Pendientes y límites

- Esperar «Aprobado por supervisor: Paso D1b».
- No tocar `:3140`, la base real ni `.env.local`; no ejecutar migraciones reales.
- No hacer push, merge ni despliegue. La base real no requiere migración para D1b.
- La fila 12a del tablero queda en 🟡 con el hash local; el supervisor decide los siguientes pasos.
