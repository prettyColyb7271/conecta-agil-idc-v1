# Paso D1b — Chat flotante

## Estado

Implementación local en la rama `paso-d1b`, basada en `2122e37`. Pendiente de revisión del supervisor. El hash del commit de este paso se registrará en la fila 12a del tablero al cerrar el trabajo. No hubo push, merge ni despliegue.

## Cambios

- Se agregó el botón flotante con contador compartido con el menú y una ventana de chat persistente entre pantallas.
- El Cliente puede entrar directamente a su único expediente o elegir entre sus expedientes; el Gestor IDC puede buscar conversaciones por cliente o folio, filtrar «Mis clientes»/«Todos» y ver los tiempos de espera sin contenido de mensajes.
- Se agregó `GET /api/mensajes/conversaciones`, restringida a Gestor IDC, con búsqueda SQL parametrizada y respuestas sin cuerpos de mensajes.
- Se reutilizó el flujo de conversación del D1. Se conserva la lectura, el límite de envío y la confirmación de datos sensibles.
- Se quitaron los paneles «Dudas» del inicio del Cliente y de la revisión del Gestor. Se conserva la vista completa de mensajes y «Ir» en pendientes abre la conversación flotante seleccionada.
- La demo conserva mensajes de ejemplo en el almacenamiento del navegador y no abre SQLite.
- Las imágenes 40–43 muestran el chat abierto en escritorio, la lista del Gestor, la conversación con respuesta rápida y el chat del Cliente a pantalla completa en móvil (390 × 844). La imagen 44 muestra el botón cerrado con contador. Se revisó que las capturas históricas fuera del alcance no quedaran modificadas.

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
- `npm run test:e2e:isolated`: **1,167 ✅ / 0 ❌**, sumando únicamente las líneas de suites con conteo.
- `supervisor-d1-chat`: **60 ✅ / 0 ❌**.
- `supervisor-d1-demo`: **9 ✅ / 0 ❌**, ejecución independiente.
- `npm run capturas`: **257 ✅ / 0 ❌** base, **15 ✅ / 0 ❌** A10b, **33 ✅ / 0 ❌** A13 y **60 ✅ / 0 ❌** D1b; verificó 32 imágenes PNG en total.
- `git diff --check`: ✅

Las capturas 40–44 miden 1366 × 768, excepto la captura móvil 43 de 390 × 844.

## Pendientes y límites

- Esperar «Aprobado por supervisor: Paso D1b».
- No tocar `:3140`, la base real ni `.env.local`; no ejecutar migraciones reales.
- No hacer push, merge ni despliegue. La base real no requiere migración para D1b.
- La fila 12a del tablero queda en 🟡 con el hash local; el supervisor decide los siguientes pasos.
