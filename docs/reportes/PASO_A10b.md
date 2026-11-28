# Paso A10b · Administración de cuentas

## Alcance

Implementado en la rama local `paso-a10b`, creada desde `desarrollo` (`691867c`). El alcance se limita a la administración de cuentas de la plataforma; A11 y A12 no se modificaron.

- Alta administrativa de Clientes y administradores de respaldo mediante enlaces de un solo uso. La contraseña la define la persona titular.
- El admin de respaldo requiere OneAuth reciente para su creación y reactivación; el límite es de tres administradores activos y se aplica dentro de la transacción.
- Los cambios de rol y correo se rechazan por API. La pantalla explica que el cambio de rol requiere dar de baja la cuenta y crear otra, conservando el historial.
- Filtros por rol, estado y MFA pendiente; contadores por estado; CSV con nombre, rol, estado, MFA y último acceso. El archivo no contiene correos ni teléfonos, y las fechas se muestran en hora local de Hermosillo (`dd/mm/aaaa hh:mm`).
- Panel lateral de Accesos con sesiones activas, cierre individual, los últimos eventos de autenticación y recuperación con IP truncada, y enlace a Auditoría filtrada.
- Edición de nombre(s), apellidos y teléfono con OneAuth reciente. La bitácora guarda los campos modificados, nunca sus valores.

No se necesitó una migración. El enlace para definir contraseña del administrador solo se acepta si lo emitió una cuenta administradora activa.

## Validación aislada

La validación se ejecutó en una copia aislada preparada con `npm ci`; usó `LOCAL_DATA_DIR` temporal, una base ficticia y transportes locales. No se llamó a Zoho ni a Resend y no se leyó `.env.local`.

| Comprobación | Resultado |
|---|---:|
| ESLint | ✅ |
| `npx --no-install tsc --noEmit` | ✅ |
| `npm run plantillas:check` | ✅ |
| `npm run build` en modo local | ✅ |
| `npm run test:e2e:isolated` | ✅ 29 suites, **1,018 / 0** |
| Suite `supervisor-a10b-cuentas.mjs` | ✅ **15 / 0** |
| Suite `supervisor-a8b-recuperacion.mjs` | ✅ **19 / 0** |
| `npm run capturas` | ✅ **272 / 0**, 25 PNG verificados |

La regresión A10b comprueba, entre otros casos, MFA reciente y el tope de tres admins activos al reactivar, el rechazo de cambios de rol/correo, el texto visible sobre el cambio de rol, las fechas y el enmascarado del CSV, además del cierre individual de sesiones y los controles de acceso por rol. La recuperación A8b permanece cubierta en la regresión.

Las capturas ficticias nuevas son la Imagen 32 (filtros y contadores) y la Imagen 33 (Accesos de una cuenta), ambas de 1366 × 768. El runner verifica que no incluyan enlaces de acceso, códigos de recuperación conocidos ni QR.

En la carpeta OneDrive se ejecutaron `npm run build` y `npm run db:migrate` (sin seed). El servicio `start:local` quedó activo; `/api/health` respondió 200 en modo local con schema 13.

`npm ci` reportó siete vulnerabilidades moderadas en dependencias; no se modificaron dependencias.

## Rama y commits

Cambios locales en `paso-a10b`; commits lógicos:

- `6cfb631` — seguridad de reactivación y cierre del núcleo A10b.
- `342e8c6` — explicación visible sobre cambios de rol.
- `1d81f15` — formato de fecha y hora del CSV.

Sin push ni merge; `main` no se modificó. El paso queda pendiente de aprobación del supervisor.
