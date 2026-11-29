# Corrección R10/R11 en Zoho y espera SQLite en pruebas

## Alcance

R10 y R11 ahora se incluyen en el Gate 4 de Zoho (G3 interno), no en el Gate 3. R01–R09 permanecen en el Gate 2 y U01–U17 en el Gate 7. Esta corrección afecta al mapeo de Zoho; no modifica las reglas de cierre de Gates.

El expediente ya enviado a la cuenta real conserva la descripción anterior hasta su siguiente evento. Ese envío actualiza las descripciones de los Gates 3 y 4 usando sus IDs existentes, sin crear tareas duplicadas. Las subtareas se representan como líneas en la descripción de cada tarea. Se comprobó el cambio desde un snapshot anterior contra el simulador local, no contra Zoho real.

Se agregó `PRAGMA busy_timeout = 5000` a las conexiones SQLite de las suites concurrentes; la segunda corrección no cambia código de la aplicación.

## Evidencia

- Código y captura: commit `9512624cc294ad36a58f08056e5c8e1eae758e52`.
- La captura 19 se regeneró con `npm run capturas` en una copia aislada; muestra R10 y R11 en Gate 4. La generación terminó con 257 ✅ / 0 ❌ y la suite de capturas A10b con 15 ✅ / 0 ❌.
- La segunda corrección y este reporte están en el commit que contiene este archivo.
- `supervisor-a4`: 127 ✅ / 0 ❌; el simulador `supervisor-zoho-api`: 57 ✅ / 0 ❌, incluida la actualización de los Gates existentes sin duplicados.
- No se ejecutó el A13, ni hubo push, merge o despliegue. Ninguna prueba usó Zoho ni Resend reales; las bases de semilla fueron aisladas. No se inspeccionó ni imprimió el contenido de `.env.local`; Next.js carga su configuración al compilar y arrancar.

## Regresión completa

En copia aislada con `npm ci`: lint ✅, TypeScript ✅, `plantillas:check` ✅, build con `APP_MODE=local` ✅ y `test:e2e:isolated` ✅. Se suman únicamente las líneas de las 31 suites con conteo: **1,043 ✅ / 0 ❌**. `regresiones-pr1`, `migration-004-with-data`, `db-migrate` y `db-seed` terminaron con exit 0 sin conteo; la semilla se ejecutó solo sobre datos temporales.

| Suite | ✅ | ❌ |
|---|---:|---:|
| migration-010-with-data | 4 | 0 |
| migration-011-with-data | 3 | 0 |
| migration-012-with-data | 3 | 0 |
| migration-014-with-data | 4 | 0 |
| supervisor-a0-runner | 8 | 0 |
| supervisor-pasos-1-4 | 94 | 0 |
| supervisor-documentos | 36 | 0 |
| supervisor-paso6 | 13 | 0 |
| supervisor-gestores | 27 | 0 |
| supervisor-flujo-g0-g2 | 37 | 0 |
| supervisor-a1-firma-ui | 18 | 0 |
| supervisor-a3 | 13 | 0 |
| supervisor-paso7 | 6 | 0 |
| supervisor-flujo-g3-g7 | 68 | 0 |
| corrida-ui-g0-g7 | 228 | 0 |
| supervisor-seguridad-aislado | 10 | 0 |
| supervisor-seguridad-ataque | 38 | 0 |
| supervisor-origen-8d | 36 | 0 |
| supervisor-a4 | 127 | 0 |
| supervisor-zoho-api | 57 | 0 |
| supervisor-mfa-rotacion | 10 | 0 |
| supervisor-a9-aviso | 16 | 0 |
| supervisor-a8-admin | 26 | 0 |
| supervisor-a8b-recuperacion | 19 | 0 |
| supervisor-a6-cuentas | 26 | 0 |
| supervisor-a10b-cuentas | 15 | 0 |
| supervisor-a10-integraciones | 31 | 0 |
| supervisor-a7-admin | 38 | 0 |
| supervisor-a5-demo | 10 | 0 |
| supervisor-a5-zoho | 5 | 0 |
| supervisor-a11-zoho-usuarios | 17 | 0 |

`npm ci` informó siete vulnerabilidades moderadas en dependencias; no se modificaron dependencias en este paso.

## Servidor local

Se detuvo únicamente el servidor de :3140 y se compiló en OneDrive con `APP_MODE=local`. Se verificó que no había migraciones pendientes y `db:migrate` confirmó schema 14, sin ejecutar ninguna semilla. `npm run start:local` quedó activo: `/api/health` respondió HTTP 200, modo local, schema 14. No se activó la sincronización de Gestores en la base real.
