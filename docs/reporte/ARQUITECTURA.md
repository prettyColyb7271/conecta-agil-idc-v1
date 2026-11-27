# 6. Descripción técnica de la plataforma

## Alcance de esta descripción

Este documento describe el árbol de trabajo `desarrollo` disponible en el commit `d29d462` (A1 integrado). No se encontraron en esa rama los cambios de A2 (`645dc98`, rama `paso-a2`) ni un commit A3. Por eso, las pantallas de registro de eventos G3–G7 y las mejoras previstas en A3 no se presentan como disponibles en esta versión. Los cambios de ramas posteriores se identifican con ★ y su paso.

## 6.1 Tecnologías

Versiones declaradas en [`package.json`](../../package.json). Los rangos con `^` son los rangos permitidos por el manifiesto, no una afirmación de que cada instalación resuelva a una versión idéntica.

| Componente | Versión declarada | Uso |
|---|---:|---|
| Next.js | `^16.4.6` | Aplicación web, páginas y Route Handlers. |
| React / React DOM | `19.3.0` | Interfaz. |
| TypeScript | `^5` | Tipado de aplicación y scripts. |
| Tailwind CSS / `@tailwindcss/turbopack` | `^4` | Estilos y procesamiento CSS. |
| Node.js `node:sqlite` | Integrado en Node.js; el proyecto no fija `engines.node` | Persistencia SQLite en modo local. |
| `pdf-lib` | `^1.17.1` | Lectura, edición y generación de PDF, incluido F-01. |
| `docxtemplater` / `pizzip` | `3.67.5` / `3.1.7` | Renderizado de formatos DOCX y manejo del paquete ZIP. |
| `qrcode.react` | `^4.2.0` | QR local para vincular una aplicación TOTP. |
| ESLint / `eslint-config-next` | `^9` / `^16.4.6` | Lint. |

## 6.2 Modos y arquitectura

- **Demo (`APP_MODE=demo`, valor por defecto):** selección de perfiles de demostración en la página de inicio y datos ilustrativos del navegador. La base mock vive en memoria; el adaptador mock rechaza la carga y lectura de archivos. No es autenticación local real.
- **Local (`APP_MODE=local`):** Route Handlers usan usuarios, sesiones, expedientes y permisos locales con SQLite (`node:sqlite`). Las credenciales y los roles se validan en el servidor.
- **Directorio de datos:** `LOCAL_DATA_DIR` cuando está definido; de lo contrario `%LOCALAPPDATA%\ConectaAgil` en Windows, o `local-data` bajo el directorio de trabajo si `LOCALAPPDATA` no existe. SQLite usa `conecta-agil.sqlite` y WAL; los archivos viven en `documents/`. El código avisa si el directorio se encuentra dentro de OneDrive.
- **Correo:** `EMAIL_TRANSPORT=file` escribe mensajes JSON en `LOCAL_DATA_DIR/outbox` (o `local-data/outbox`); `resend` envía por la API de Resend con variables de entorno. No es una integración Zoho.
- **Generación de formatos:** `lib/data/formats.ts` y `lib/data/templates.ts` administran F-01–F-06, sus versiones y plantillas; `pdf-lib` y `docxtemplater` procesan los archivos.
- **Capas de datos:** `lib/data/` aplica reglas del expediente; `lib/auth.ts` gestiona sesiones, roles, contraseñas y MFA; `lib/adapters/` selecciona adaptadores mock/local; `lib/db/` contiene SQLite, migraciones y validación de nombres de tabla/columna.
- **Almacenamiento:** el adaptador local restringe las rutas al directorio de archivos y calcula SHA-256 al guardar. No hay cifrado en reposo implementado por esta capa.
- **Exportaciones:** los adaptadores declaran exportación local/Zoho/Supabase, pero sus operaciones todavía arrojan “no habilitado”; no se debe inferir que existe una sincronización.

### Diagrama

La fuente editable de la **Figura 1** está en [`diagramas/figura1-arquitectura.mmd`](diagramas/figura1-arquitectura.mmd). Zoho aparece punteado como trabajo futuro, no como una conexión activa.

## 6.3 Inventario de API

Los permisos indicados corresponden a los controles del código de esta rama. “Cliente/IDC con acceso” significa que además se valida la pertenencia o asignación del expediente. Ninguna ruta concede acceso al contenido de un expediente al rol `admin_seguridad`.

| Método | Ruta | Roles / condición | Función |
|---|---|---|---|
| `GET` | `/api/health` | Sin sesión | Estado del adaptador, modo y, en local, versión de esquema y conteos. |
| `POST` | `/api/auth/login` | Público; cuenta activa | Verifica contraseña; crea sesión o desafío MFA. |
| `POST` | `/api/auth/mfa/verify` | Público con desafío MFA vigente | Verifica TOTP/código de respaldo y crea sesión. |
| `POST` | `/api/auth/register` | Público | Registra una solicitud de cuenta; no concede acceso automáticamente. |
| `GET` | `/api/auth/recovery` | Gestor IDC o administrador de seguridad | Consulta solicitudes de recuperación pendientes. |
| `POST` | `/api/auth/recovery` | Público para solicitar; IDC/admin para generar enlace de cliente | Registra una solicitud genérica o genera un enlace de un solo uso para un cliente. |
| `POST` | `/api/auth/setup-password` | Público con token de un solo uso válido | Establece contraseña inicial; el token tiene expiración y se guarda como hash. |
| `POST` | `/api/auth/change-password` | Usuario autenticado | Cambia contraseña y revoca sus otras sesiones activas. |
| `POST` | `/api/auth/logout` | Sesión local | Revoca la sesión y elimina cookies. |
| `GET` | `/api/auth/clear` | Sin sesión | Limpia cookies y redirige solo a una ruta local segura. |
| `GET`, `POST` | `/api/auth/mfa` | Usuario autenticado; MFA local | Consulta, inicia, confirma o desactiva MFA para la propia cuenta. |
| `GET` | `/api/expedientes` | Cliente o IDC | Lista expedientes visibles para el usuario; IDC recibe opciones de asignación. |
| `POST` | `/api/expedientes` | Gestor IDC | Crea expediente y asigna cliente/responsable. |
| `GET` | `/api/expedientes/[id]` | Cliente/IDC con acceso | Lee datos y avance del expediente. |
| `PATCH` | `/api/expedientes/[id]` | Cliente/IDC con acceso, según acción | Actualiza captura del cliente, corrige datos como IDC o cambia asignación. |
| `POST` | `/api/expedientes/[id]/privacy` | Cliente propietario | Registra aceptación del aviso de privacidad. |
| `GET` | `/api/expedientes/[id]/requirements/[code]` | Cliente/IDC con acceso | Consulta requisito, versión y observaciones permitidas para el rol. |
| `POST` | `/api/expedientes/[id]/requirements/[code]` | Gestor IDC | Valida, observa o justifica como no aplicable un requisito; aplica cuatro ojos. |
| `GET`, `POST` | `/api/expedientes/[id]/gates` | `GET`: Cliente/IDC con acceso; `POST`: Gestor IDC | Consulta Gates; cierra/reabre un Gate o registra un evento externo sujeto a sus reglas. |
| `GET`, `POST` | `/api/expedientes/[id]/formats` | `GET`: Cliente/IDC con acceso; `POST`: Gestor IDC | Lista o genera/regenera formatos del expediente. |
| `POST` | `/api/expedientes/[id]/documents` | Cliente o IDC según operación, catálogo y estado | Carga un requisito/escaneo firmado; con `eventType`, IDC carga evidencia externa y crea su evento. |
| `GET` | `/api/documents/[id]` | Cliente/IDC con acceso al expediente | Descarga un documento autorizado; se comprueba el alcance antes de servir el archivo. |
| `GET`, `PATCH` | `/api/notifications` | Usuario autenticado | Lista notificaciones propias y marca su lectura. |
| `GET` | `/api/gestor/pendientes` | Gestor IDC | Lista pendientes de revisión y asignación del gestor. |
| `GET`, `POST` | `/api/coordinator/requests` | Gestor IDC | Revisa solicitudes de cuenta y aprueba o rechaza con motivo. |
| `GET`, `POST` | `/api/admin/users` | Administrador de seguridad con MFA | Consulta y administra metadatos de cuentas; emite acciones de recuperación. No expone archivos ni contenido del expediente. |
| `GET` | `/api/admin/access` | Administrador de seguridad con MFA | Consulta/exporta metadatos de auditoría y acceso, no el contenido documental. |
| `GET`, `POST` | `/api/templates` | Gestor IDC | Lista y administra versiones de plantillas. |
| `GET` | `/api/templates/[id]` | Gestor IDC | Lee/descarga una plantilla autorizada. |

La UI actual de Gestor en esta rama implementa revisión de requisitos y firma G2; la pantalla no presenta todavía el flujo completo de eventos de G3–G7. ★ La UI de eventos G3–G7 corresponde a A2; el reproceso selectivo D10 está en la rama `paso-a2`, commit `645dc98`, pendiente de integración en esta copia de `desarrollo`.

## 6.4 Modelo de datos

Fuente: migraciones [`lib/db/migrations/`](../../lib/db/migrations/), de `001_inicial.sql` a `008_mfa_seguridad.sql`. Las columnas enumeradas son las principales para el propósito descrito, no una reproducción de cada columna.

| Tabla | Propósito | Columnas clave |
|---|---|---|
| `users` | Identidad, rol y estado de cuenta. | `email`, `role`, `status`, `password_hash`, `must_change_password`. |
| `account_requests` | Solicitudes de registro y decisión IDC. | `email`, `requested_role`, `status`, `reviewed_by`, `reason`. |
| `sessions` | Sesiones revocables y con expiración. | `user_id`, `session_token_hash`, `expires_at`, `revoked_at`. |
| `expedientes` | Caso, asignaciones principales y datos estructurados. | `folio`, `tramite`, `nivel_tension`, `cliente_id`, `gestor_id`, `status`, `data_json`, privacidad. |
| `expediente_assignments` | Historial de asignación por usuario. | `expediente_id`, `user_id`, `assignment_type`, `starts_at`, `ends_at`. |
| `requirement_catalog` | Catálogo de requisitos y reglas de integración. | `code`, `group_code`, `name`, `integra`, `reutiliza_code`, `formato_code`, validaciones. |
| `expediente_requirements` | Estado y versión actual de cada requisito por expediente. | `expediente_id`, `requirement_code`, `status`, `document_id`, `version_id`, `validated_by`. |
| `documents` | Metadatos de documentos, fuente y sensibilidad. | `expediente_id`, `requirement_id`, `document_type`, `source`, `status`, `created_by`. |
| `document_versions` | Versionado, integridad y relación con archivos. | `storage_key`, `version_number`, `sha256`, `author_id`, `source_version_id`, `change_reason`. |
| `observations` | Historial de observaciones para cliente o IDC. | `requirement_id`, `visibility`, `body`, `author_id`, `created_at`. |
| `gates` | Estado, cierre y reapertura de G0–G7. | `gate_code`, `status`, `closed_by`, `closed_at`, `reopened_at`, `reopen_reason`. |
| `external_events` | Firma, acuse, oficio, contrato y eventos de instalación/cierre. | `event_type`, `event_date`, `document_id`, `medio`, `solicitud_numero`, `vence_at`, `resultado`, `reinicio_at`. |
| `notifications` | Avisos por usuario y expediente. | `user_id`, `expediente_id`, `type`, `priority`, `body`, `read_at`. |
| `audit_events` | Bitácora de acciones y metadatos. | `actor_id`, `actor_role`, `event_type`, `entity_type`, `metadata_json`, `created_at`. |
| `export_jobs` | Esquema para tareas de exportación, aún no habilitadas. | `requested_by`, `export_type`, `status`, `manifest_path`, `error_message`. |
| `password_setup_tokens` | Enlaces temporales para establecer contraseña. | `token_hash`, `expires_at`, `used_at`, `created_by`. |
| `templates` | Versiones de plantillas de formatos. | `code`, `version`, `active`, `sha256`, `storage_key`, `mime_type`, `size_bytes`. |
| `user_mfa` | Secreto TOTP cifrado y último paso usado. | `secret_ciphertext`, `secret_iv`, `secret_auth_tag`, `enabled_at`, `last_used_step`. |
| `mfa_backup_codes` | Códigos de respaldo de un solo uso. | `user_id`, `code_hash`, `used_at`. |
| `mfa_login_challenges` | Desafíos temporales antes de emitir sesión. | `token_hash`, `expires_at`, `attempts`. |
| `password_recovery_requests` | Solicitudes de recuperación de cuenta. | `email`, `status`, `requested_at`, `handled_by`, `handled_at`. |
| `schema_migrations` | Control interno de migraciones aplicadas. | `filename`, `checksum`, `applied_at`. |

## 6.5 Dónde viven los datos y protecciones

En modo local, la base y los archivos están bajo `LOCAL_DATA_DIR` (por defecto `%LOCALAPPDATA%\ConectaAgil`), fuera de la carpeta de la aplicación. La base se llama `conecta-agil.sqlite`; los adjuntos se guardan bajo `documents/`. El directorio puede cambiarse por configuración, así que el valor efectivo debe verificarse en el equipo que ejecute el piloto. La aplicación advierte si se apunta a OneDrive.

El acceso se restringe por sesión, rol y pertenencia/asignación del expediente; las descargas se autorizan antes de resolver el archivo. Las versiones registran tamaño, MIME, autor y SHA-256. Las cookies de sesión son `httpOnly`, `sameSite=lax` y usan `secure` cuando la conexión llega por HTTPS. La auditoría impide `UPDATE` y `DELETE` con triggers SQLite. Estas medidas no equivalen a cifrado de la base ni del almacenamiento en reposo: el cifrado en reposo y las políticas de respaldo/retención siguen siendo decisiones de infraestructura.

★ A4: outbox e integración de Zoho. ★ A5: kit reproducible de datos de ensayo. ★ A6: cuentas/correo de presentación. ★ D1: chat cliente–Gestor IDC. ★ D2: gestión de exportación, integridad y respaldo. ★ D3: decisión del servidor del piloto.
