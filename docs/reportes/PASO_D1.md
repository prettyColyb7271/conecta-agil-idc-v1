# Paso D1 — avance parcial, no terminado

Este paso todavía no está listo para revisión ni integración. La rama `paso-d1` parte de `desarrollo` en `93410cb`; la migración y su registro se conservaron en `16af54c` («D1a parcial: migración 016 y registro de la tabla»). El avance posterior se conserva en «D1 parcial: chat local, API y avisos». Las partes A, B y C aún no están completas.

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

## Validación efectuada

- Migración 016: 8 ✅ / 0 ❌, con datos ficticios.
- Migraciones 010: 4 ✅ / 0 ❌; 011: 3 ✅ / 0 ❌; 012: 3 ✅ / 0 ❌; 014: 4 ✅ / 0 ❌; 015: 3 ✅ / 0 ❌.
- Lint, TypeScript, revisión de plantillas y build local: ✅ en la copia aislada.
- Regresión completa del avance actual en copia separada con `npm ci`: 36 suites con conteo, 1,125 ✅ / 0 ❌; D1: 19 ✅ / 0 ❌; migración 016: 8 ✅ / 0 ❌; A4: 127 ✅ / 0 ❌; Zoho API: 57 ✅ / 0 ❌.
- Lint, TypeScript, revisión de plantillas y builds local y demo: ✅ en la copia separada. Que compile la demo no significa que el chat demo funcione.
- Con el avance más reciente, la regresión completa pasó **1,133 ✅ / 0 ❌** en 36 suites con conteo; D1 pasó **27 ✅ / 0 ❌** y la migración 016 **8 ✅ / 0 ❌**. Las demás suites sin contador terminaron con exit 0.
- `npm run capturas` pasó en copia separada: 257 comprobaciones base, 15 A10b, 32 A13 y 25 D1; verificó 31 PNG de esa corrida.
- `npm ci` informó siete vulnerabilidades moderadas en el árbol de dependencias existente; no se cambiaron dependencias ni se aplicó `npm audit fix` en este paso.
- La comparación con `93410cb` de `globals.css`, `layout.tsx`, `AuthShell.tsx`, `ui.tsx` y capturas anteriores está vacía. No se han revisado capturas comparativas de las pantallas nuevas.

## Excepción de diseño autorizada

La dueña autorizó únicamente el cambio mínimo de navegación de `AppShell` necesario para agregar el acceso al chat como icono en el panel izquierdo, sin rediseñar ni alterar opciones existentes. El diff de `AppShell` contiene solo la importación y la inserción del acceso local; las opciones anteriores y sus estilos no se cambiaron. Falta la comprobación visual comparativa completa.

## Aviso de privacidad: propuesta pendiente

El aviso actual no menciona expresamente los mensajes del expediente. Propuesta, sin cambiar `AVISO_VERSION`: «IDC conserva los mensajes intercambiados sobre tu expediente como parte de la atención y seguimiento de tu trámite. [CONFIRMAR con IDC]». IDC y su asesor legal deben revisar el texto y decidir si requiere una nueva versión.

## Pendientes

Faltan el funcionamiento del chat y sus rutas en modo demo, pruebas de los casos restantes y documentación final, incluido el índice externo. La demo existente usa un rol guardado en el navegador, mientras que el adaptador mock del servidor se crea de nuevo y no identifica ni aísla navegadores: no se debe confundir esto con autenticación real ni guardar mensajes en memoria global compartida. Las nuevas páginas indican expresamente que la demo aún no está disponible. El avance no debe desplegarse ni considerarse aprobado. No se ha aplicado la migración a la base real ni se ha tocado `:3140`; el cierre sobre ellos sigue sujeto a aprobación del supervisor y autorización de la dueña. No hubo push, merge ni despliegue.
