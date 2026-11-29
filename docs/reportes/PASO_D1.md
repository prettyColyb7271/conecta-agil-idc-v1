# Paso D1 — avance parcial, no terminado

Este paso todavía no está listo para revisión ni integración. La rama `paso-d1` parte de `desarrollo` en `93410cb`; la migración y su registro se conservaron en `16af54c` («D1a parcial: migración 016 y registro de la tabla»). El avance posterior se conserva en «D1 parcial: chat local, API y avisos». Las partes A, B y C aún no están completas.

## Avance

- Se creó la migración 016 con la tabla de mensajes, índice y protecciones contra borrado, reemplazo y cambios distintos a marcar la lectura.
- Se registró la tabla en los tipos, el esquema y el adaptador mock. Se agregó una prueba de migración y se ajustaron expectativas de versión de pruebas existentes.
- La copia A14 indicada estaba limpia en `93410cb`; se retiró esa copia y se borró la rama `paso-a14`, sin tocar las demás copias.
- Se agregó la API local, usando `getExpediente` y la misma visibilidad; el cliente ajeno recibe 404 y el administrador 403. El límite es de 20 mensajes por minuto y usuario.
- La bitácora registra `mensaje_enviado` con la longitud, y `consulta_mensajes` al abrir; no registra el texto. Las notificaciones y correos contienen solo un aviso genérico y el folio, sin el contenido.
- Se añadieron paneles locales, contador, menú, preguntas frecuentes, respuestas rápidas y pendientes por responder. Las preguntas y respuestas están marcadas `[CONFIRMAR con IDC]` en el archivo fuente y necesitan validación.

## Validación efectuada

- Migración 016: 8 ✅ / 0 ❌, con datos ficticios.
- Migraciones 010: 4 ✅ / 0 ❌; 011: 3 ✅ / 0 ❌; 012: 3 ✅ / 0 ❌; 014: 4 ✅ / 0 ❌; 015: 3 ✅ / 0 ❌.
- Lint, TypeScript, revisión de plantillas y build local: ✅ en la copia aislada.
- Regresión completa del avance actual en copia separada con `npm ci`: 36 suites con conteo, 1,125 ✅ / 0 ❌; D1: 19 ✅ / 0 ❌; migración 016: 8 ✅ / 0 ❌; A4: 127 ✅ / 0 ❌; Zoho API: 57 ✅ / 0 ❌.
- Lint, TypeScript, revisión de plantillas y builds local y demo: ✅ en la copia separada. Que compile la demo no significa que el chat demo funcione.
- La comparación con `93410cb` de `globals.css`, `layout.tsx`, `AuthShell.tsx`, `ui.tsx` y capturas anteriores está vacía. No se han revisado capturas comparativas de las pantallas nuevas.

## Excepción de diseño autorizada

La dueña autorizó únicamente el cambio mínimo de navegación de `AppShell` necesario para agregar el acceso al chat como icono en el panel izquierdo, sin rediseñar ni alterar opciones existentes. El diff de `AppShell` contiene solo la importación y la inserción del acceso local; las opciones anteriores y sus estilos no se cambiaron. Falta la comprobación visual comparativa completa.

## Aviso de privacidad: propuesta pendiente

El aviso actual no menciona expresamente los mensajes del expediente. Propuesta, sin cambiar `AVISO_VERSION`: «IDC conserva los mensajes intercambiados sobre tu expediente como parte de la atención y seguimiento de tu trámite. [CONFIRMAR con IDC]». IDC y su asesor legal deben revisar el texto y decidir si requiere una nueva versión.

## Pendientes

Faltan el funcionamiento del chat y sus rutas en modo demo, las métricas administrativas, pruebas de los casos restantes, capturas y documentación final. En particular, la métrica «sin responder más de 24 h» requiere asociar mensajes de un mismo expediente; el prompt limita la consulta administrativa a fechas, roles y marcas de lectura, que no permiten realizar esa asociación. Se requiere aclarar esa restricción sin exponer texto, folios ni nombres. El avance no debe desplegarse ni considerarse aprobado. No se ha aplicado la migración a la base real ni se ha tocado `:3140`; el cierre sobre ellos sigue sujeto a aprobación del supervisor y autorización de la dueña. No hubo push, merge ni despliegue.
