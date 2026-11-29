# Paso D1 — avance parcial, no terminado

Este paso todavía no está listo para revisión ni integración. La rama `paso-d1` parte de `desarrollo` en `93410cb`; la migración y su registro se conservan en el commit «D1a parcial: migración 016 y registro de la tabla». Las partes A, B y C siguen pendientes.

## Avance

- Se creó la migración 016 con la tabla de mensajes, índice y protecciones contra borrado, reemplazo y cambios distintos a marcar la lectura.
- Se registró la tabla en los tipos, el esquema y el adaptador mock. Se agregó una prueba de migración y se ajustaron expectativas de versión de pruebas existentes.
- La copia A14 indicada estaba limpia en `93410cb`; se retiró esa copia y se borró la rama `paso-a14`, sin tocar las demás copias.

## Validación efectuada

- Migración 016: 8 ✅ / 0 ❌, con datos ficticios.
- Migraciones 010: 4 ✅ / 0 ❌; 011: 3 ✅ / 0 ❌; 012: 3 ✅ / 0 ❌; 014: 4 ✅ / 0 ❌; 015: 3 ✅ / 0 ❌.
- Lint, TypeScript, revisión de plantillas y build local: ✅ en la copia aislada.
- Regresión completa del avance parcial: 35 suites con conteo, 1,106 ✅ / 0 ❌; A4: 127 ✅ / 0 ❌; Zoho API: 57 ✅ / 0 ❌.
- El build demo, las pruebas del chat D1 y las capturas no se ejecutaron.
- La comparación con `93410cb` de `globals.css`, `layout.tsx`, `AppShell.tsx`, `AuthShell.tsx` y `ui.tsx` está vacía. No se han revisado capturas comparativas.

## Excepción de diseño autorizada

La dueña autorizó únicamente el cambio mínimo de navegación de `AppShell` necesario para agregar el acceso al chat como icono en el panel izquierdo, sin rediseñar ni alterar opciones existentes. Ese acceso todavía no se ha implementado; `AppShell` permanece intacto. Al implementarlo habrá que verificar estrictamente que el resto del diseño no cambió y documentar el diff excepcional.

## Aviso de privacidad: propuesta pendiente

El aviso actual no menciona expresamente los mensajes del expediente. Propuesta, sin cambiar `AVISO_VERSION`: «IDC conserva los mensajes intercambiados sobre tu expediente como parte de la atención y seguimiento de tu trámite. [CONFIRMAR con IDC]». IDC y su asesor legal deben revisar el texto y decidir si requiere una nueva versión.

## Pendientes

Faltan las reglas de visibilidad y datos, API, interfaz y acceso al menú, indicadores y pendientes, notificaciones y correo, preguntas frecuentes, métricas administrativas, modo demo, pruebas completas, capturas, documentación y los tres commits requeridos. Se debe confirmar con IDC el texto de las preguntas frecuentes. No se ha aplicado la migración a la base real ni se ha tocado `:3140`; el cierre sobre ellos sigue sujeto a aprobación del supervisor y autorización de la dueña. No hubo push, merge ni despliegue.
