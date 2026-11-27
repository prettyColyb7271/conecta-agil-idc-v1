# 9. Seguridad y control

Este resumen se limita a controles observables en el código de `desarrollo` (`3554d68`, A2 + A3/A3b). No es una certificación ni sustituye una revisión de despliegue, configuración, sistema operativo o almacenamiento.

| Control | Implementación y límites | Fuente |
|---|---|---|
| Autenticación y roles | En modo local, contraseña verificada en servidor, sesión expirable y revocable; `requireRole` limita páginas y los Route Handlers vuelven a comprobar usuario/rol. En demo se elige un perfil ilustrativo, sin validación de contraseña. | [`lib/auth.ts`](../../lib/auth.ts), [`app/page.tsx`](../../app/page.tsx), `app/api/auth/` |
| Contraseñas | Hash `scrypt` con salt aleatorio; verificación con comparación en tiempo constante. Cambiar contraseña exige al menos 12 caracteres y revoca otras sesiones. | `lib/auth.ts`, `app/api/auth/change-password/route.ts` |
| MFA / OneAuth | TOTP de seis dígitos, periodo de 30 segundos, URI `otpauth://` y QR generado localmente. Compatible con OneAuth u otra aplicación Authenticator; no integra una API de Zoho OneAuth. MFA es obligatorio para `admin_seguridad`; `MFA_REQUIRED_ROLES` permite exigirlo a otros roles. | `lib/auth.ts`, [`components/MfaSetup.tsx`](../../components/MfaSetup.tsx), `app/api/auth/mfa/route.ts` |
| Secreto MFA | Se cifra con AES-256-GCM usando una clave de entorno `MFA_ENCRYPTION_KEY`; la base conserva ciphertext, IV y tag. La clave no debe incluirse en código, capturas, commits ni este reporte. | `lib/auth.ts`, migración `008_mfa_seguridad.sql` |
| Anti-reutilización TOTP | Solo se acepta un paso TOTP mayor que `last_used_step`; un mismo código/paso ya aceptado no se vuelve a aceptar. Los códigos de respaldo se almacenan como hash y se marcan usados. | `lib/auth.ts` (`verifyTotpCode`, `verifyUserMfa`) |
| Desafío MFA | Se guarda hash del token del desafío, con expiración de cinco minutos y máximo de cinco intentos antes de invalidarlo. | `lib/auth.ts`, `app/api/auth/mfa/verify/route.ts` |
| Enlace para definir contraseña | Token aleatorio, almacenamiento en hash, expiración de 24 horas, uso único y revocación de sesiones tras cambiar la clave. La ruta limita la operación a cuentas activas de Cliente o Gestor IDC. | `lib/auth.ts`, `app/api/auth/setup-password/route.ts` |
| Validación de origen | Las escrituras sensibles requieren encabezado `Origin`; se acepta solo origen de la solicitud/host o valores configurados (`PUBLIC_BASE_URL`, `ALLOWED_ORIGINS`). Origen faltante o no permitido devuelve 403. | `lib/auth.ts` (`assertSameOrigin`) y Route Handlers |
| Control de acceso a expediente | Los datos y archivos se obtienen mediante funciones de acceso al expediente y se filtran por usuario/rol; las rutas administrativas no incluyen el rol admin en los endpoints de contenido. | `lib/data/expedientes.ts`, `lib/data/documents.ts`, `app/api/expedientes/`, `app/api/documents/` |
| Cuatro ojos | Un Gestor IDC no puede validar un documento que subió; tampoco puede verificar su propio escaneo firmado. El cierre de G7 exige un Gestor IDC distinto de la persona responsable del expediente. | `lib/data/documents.ts`, `lib/data/gates.ts`, `components/LocalGestorReview.tsx` |
| Auditoría | Las acciones se añaden a `audit_events`; migración `001_inicial.sql` crea triggers que rechazan `UPDATE` y `DELETE` sobre la bitácora. Las consultas autorizadas al detalle y la apertura del portal del cliente también registran `consulta_detalle_expediente` con `metadata_json` vacío; no guardan el contenido consultado. | `lib/auth.ts` (`auditEvent`), `app/api/expedientes/[id]/route.ts`, `app/portal/datos.ts`, migración `001_inicial.sql`; base `3554d68` |
| Integridad de archivos | Al cargar un archivo se registra su SHA-256, tamaño, MIME y autor; el adaptador local comprueba que la clave de almacenamiento permanezca dentro de la raíz configurada. La huella detecta diferencias, no cifra el documento. | `lib/data/documents.ts`, `lib/adapters/local.ts` |
| Cookies | Cookies de sesión `httpOnly`, `sameSite=lax`, con expiración y atributo `secure` cuando la petición usa HTTPS. | `lib/auth.ts` (`sessionCookieOptions`) |
| Privacidad frente a admin | `admin_seguridad` consulta cuentas y metadatos de acceso, pero la API le niega lista/detalle de expedientes, documentos, requisitos y archivos. No se debe confundir la administración de seguridad con acceso al contenido. | `app/api/expedientes/route.ts`, `app/api/expedientes/[id]/route.ts`, `app/api/admin/` |

## Figura 8 · Acceso y autorización

Fuente Mermaid: [`diagramas/figura8-acceso.mmd`](diagramas/figura8-acceso.mmd). El diagrama representa la configuración local; el modo demo es un flujo ilustrativo separado.

![Figura 8 · Acceso y autorización](diagramas/figura8-acceso.png)

## Límites importantes

- SQLite/archivos locales no reciben cifrado en reposo de esta aplicación. La seguridad de Windows, permisos de carpeta, disco, copias de respaldo y custodia de `MFA_ENCRYPTION_KEY` forman parte de la operación.
- Los enlaces y cookies requieren HTTPS en una exposición de red; `secure` depende del protocolo detectado.
- La UI demo no autentica personas ni protege información real; solo usarla con datos ficticios.
- La bitácora es append-only frente a la aplicación SQLite, pero no equivale por sí sola a almacenamiento externo inmutable o monitoreo centralizado.
- Zoho, nube IDC, retención y respaldo siguen pendientes de decisión/configuración.
