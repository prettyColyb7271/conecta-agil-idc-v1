# 10. Resumen de pruebas

## Regresión aislada del código integrado

## Actualización D1

En una copia aislada con `npm ci`, la regresión completa pasó **1,137 ✅ / 0 ❌** en 36 suites con conteo; D1 local obtuvo **30 ✅ / 0 ❌** y la migración 016 **8 ✅ / 0 ❌**. Lint, TypeScript, plantillas y builds local y demo pasaron. La prueba demo independiente pasó **8 ✅ / 0 ❌** con SQLite bloqueado; usa almacenamiento aislado por navegador y las rutas de chat del servidor responden 404, excepción autorizada. `npm run capturas` verificó 31 PNG: 23 base, dos de A10b, dos de A13 y cuatro de D1. Solo las imágenes nuevas 40–43 se incorporaron a la rama, con datos ficticios. El paso espera revisión del supervisor.

## Actualización D1b

En la rama local `paso-d1b`, basada en `2122e37`, lint, TypeScript, plantillas y los builds de producción local y demo pasaron. La regresión aislada completa obtuvo **1,167 ✅ / 0 ❌**, sumando únicamente suites con contador; `supervisor-d1-chat` obtuvo **60 ✅ / 0 ❌**. El build demo y la suite `supervisor-d1-demo`, ejecutada por separado, pasaron; esta última obtuvo **9 ✅ / 0 ❌**. La corrida completa de capturas pasó: 257 comprobaciones base, 15 A10b, 33 A13 y 60 D1b; verificó 32 imágenes. Las imágenes 40–44 usan datos ficticios; la 43 mide 390 × 844. Sin push, merge, despliegue, migración real ni acciones sobre `:3140` o `.env.local`. Pendiente de revisión del supervisor.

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
