# Paso A10 · Administración de integraciones y almacenamiento

## Alcance

A10 se implementó en `paso-a10`, rama local basada en `desarrollo` (`77dc5af`). Incluye el punto 0 de revisión de Paso Docs: contraseña mínima de 12 caracteres en registro, nueva captura 06 con una observación normal y corrección de alcance en Arquitectura. Se mantiene fuera de alcance A10b, A11 y A12.

Commits de implementación: `60a2a78` (punto 0) y `46bc2b0` (integraciones, almacenamiento y pruebas). Ajustes de revisión: `7cbaf2d` (rotación MFA), `cffbd0d` (scopes Zoho), `820d0be` (credenciales del servidor) y `9e7d61a` (captura de almacenamiento).

La pantalla local de administración permite configurar Zoho Projects y Resend, cambiar sus transportes, consultar almacenamiento e integridad y crear respaldos. En modo demo las integraciones son de solo lectura y la migración a nube solo aparece como **Próximamente**. No se habilitó acceso de consola, explorador de archivos ni restauración desde la web.

## Implementación

- Migración 013 (`integration_settings`) y centralización en `lib/integrations/settings.ts`: los valores guardados en la plataforma prevalecen sobre las variables del servidor; la caché se invalida al guardar y al consultar el estado.
- Claves, secretos, refresh token y API key se cifran con AES-256-GCM y una subclave HKDF derivada de `MFA_ENCRYPTION_KEY` con la etiqueta `conecta-integraciones`. La pantalla, API, bitácora y logs no vuelven a mostrar sus valores. Guardar o cambiar transporte requiere MFA reciente; la bitácora registra campos, no valores.
- Conexión de Zoho Projects con Self Client, detección de portal/proyecto y prueba de conexión. Si OAuth no informa scopes, la prueba confirma el acceso de lectura necesario; scopes informados explícitamente que estén incompletos mantienen bloqueada la API.
- Desconectar Zoho o limpiar Resend advierte si siguen configuradas credenciales del servidor; las credenciales solo de servidor se identifican sin revelar sus valores.
- Configuración de Resend, remitente, correo de prueba y cambio entre Archivo/Resend. Las tarjetas Zoho CRM y Desk siguen sin configurar.
- `/admin/almacenamiento` muestra metadatos por folio, revisión SHA-256 y respaldos con manifiesto; conserva los últimos siete. La restauración es exclusivamente CLI y comprueba servidor detenido y manifiesto.
- La rotación MFA re-cifra también los secretos de integraciones.
- Las regresiones A10 bloquean solicitudes externas y usan simuladores locales. No se llamó a Zoho ni a Resend reales.

## Validación

La validación se ejecutó en una copia temporal con `npm ci`, sin `.env.local`, modo local y datos ficticios.

| Comprobación | Resultado |
|---|---:|
| ESLint | ✅ |
| `npx tsc --noEmit` | ✅ |
| `npm run plantillas:check` | ✅ |
| `npm run build` en modo local | ✅ |
| `npm run test:e2e:isolated` | ✅ 28 suites con conteo: **1003 ✅ / 0 ❌** |
| `supervisor-a10-integraciones.mjs` | ✅ **31 ✅ / 0 ❌** |
| `npm run capturas` | ✅ **257 ✅ / 0 ❌**; 23 imágenes verificadas |
| Imágenes A10 | ✅ `a10-integraciones.png` y `a10-almacenamiento.png`, 1366×768; sin secretos ni datos documentales |

La regresión aislada incluye las pruebas anteriores de recuperación del Cliente (8d), las pantallas de carga/error y la suite A10. La suite A10 verifica la rotación con `.env.local` ficticio, los casos de scopes ausentes e incompletos, las advertencias de credenciales de servidor y que la captura muestre **45 bytes** tanto en documentos como en uso por folio. Cuatro rutinas de migración/arranque terminan con exit 0 sin contador propio. El reporte de pruebas contiene el desglose de las 28 suites con conteo.

## Comprobación local

- Se generó antes de migrar una copia de `conecta-agil.sqlite` en `%LOCALAPPDATA%\ConectaAgil\respaldos\antes-migracion-013-<fecha>.sqlite`. La copia existe, mide **450,560 bytes** y su SHA-256 coincide con el original previo a la migración.
- `npm run build` en la carpeta de OneDrive tras los ajustes: ✅.
- La migración 013 inicial dejó `schemaVersion=13`; para estos ajustes no se volvió a migrar ni se ejecutó `db:seed`.
- `npm run start:local` tras el build: ✅ `/api/health` respondió **HTTP 200**, modo `local`, `schemaVersion=13`, `db=sqlite`.

## Documentación y capturas

- [Respaldos](../RESPALDOS.md): creación, verificación, restauración CLI y regla 3-2-1.
- [Seguridad y rotación](../SEGURIDAD_ROTACION.md): cambios de Zoho y Resend desde Integraciones.
- Imágenes 30–31: [Integraciones](img/a10-integraciones.png) y [Almacenamiento](img/a10-almacenamiento.png).
- Imagen 06 se volvió a generar con una observación normal de requisito, sin el bloque de reproceso CFE; la imagen 22b no se modificó.

## Estado

A10 queda implementado en `paso-a10`, pendiente de revisión del supervisor. No hubo push ni merge; `desarrollo` permanece en `77dc5af`, `main` no cambió y Vercel permanece en `45253f9`. Se retiró el worktree temporal `conecta-a10-validation-77dc5af`; queda solo el worktree de OneDrive.
