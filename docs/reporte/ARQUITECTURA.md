# 6. Descripción técnica de la plataforma

## Alcance de esta descripción

Este documento describe la aplicación integrada en `desarrollo` en el commit `3554d68` (A2, A3 y A3b). `docs-reporte` se rebasó sobre esa base y los cambios de esta rama son documentales. Las pantallas de eventos externos, el reproceso selectivo, las alertas de vigencia y los indicadores reales descritos abajo se cotejaron con el código de ese commit. La ★ se reserva para trabajo futuro: A4, A5, A6, D1, D2 y D3.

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

![Figura 1 · Arquitectura actual](diagramas/figura1-arquitectura.png)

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
| `GET` | `/api/expedientes/[id]` | Cliente/IDC con acceso | Lee datos y avance del expediente y registra la consulta del detalle en auditoría, sin contenido (`app/api/expedientes/[id]/route.ts`). |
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

La pantalla del Gestor incluye eventos externos en los Gates 4–8, formularios de firma, y reproceso CFE selectivo D10; el portal presenta los documentos y observaciones que corresponden al cliente. El helper `lib/gate-display.ts` traduce códigos internos G0–G7 a “Gate 1–8” en mensajes visibles, sin cambiar los códigos almacenados (`components/LocalGestorReview.tsx`, `components/RegistrarEventos.tsx`, `app/portal/LocalPortal.tsx`).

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

Las visitas autorizadas al detalle del expediente por el Gestor IDC y la apertura del portal del cliente registran `consulta_detalle_expediente` en `audit_events`; `metadata_json` queda vacío para esos eventos. La auditoría registra quién y qué expediente consultó, no el contenido del expediente (`app/api/expedientes/[id]/route.ts`, `app/portal/datos.ts`, `lib/auth.ts`).

## 6.6 Flujo, fechas e indicadores actuales

- **Reproceso CFE selectivo:** el Gestor selecciona requisitos R01–R11 y proporciona retroalimentación individual; solo esos requisitos se observan y se reinicia su validación. Las notas internas tienen visibilidad `interno_idc`; el portal recibe únicamente notas de cliente. El reproceso reabre el Gate 2 y bloquea los posteriores; el Gate 4 requiere un acuse registrado después del último reinicio. Si R01 o R07 fue observado, se exige una nueva firma presencial y escaneo verificado antes de cerrar el Gate 3 (`lib/data/gates.ts`, `components/RegistrarEventos.tsx`, `components/ReprocesoCfe.tsx`, `tests/e2e/corrida-ui-g0-g7.mjs`).
- **Vigencia y fechas:** `sumarMesesCalendario` calcula meses de calendario y ajusta al último día cuando el mes destino no tiene el día original. El oficio favorable o condicionado muestra vencimiento y días restantes mientras el Gate 6 no esté cerrado: más de 10 días es informativo; 10 o menos y el vencido usan alerta roja. Las fechas visibles de esos avisos, el panel de reproceso y la revisión de eventos se formatean `dd/mm/aaaa` con `formatoFecha` (`lib/fechas.ts`, `lib/vigencia-oficio.ts`, `lib/data/documents.ts`, `lib/data/gates.ts`, `components/AlertaVigenciaOficio.tsx`, `components/ReprocesoCfe.tsx`).
- **Indicadores locales:** `/gestor` calcula expedientes por Gate, semáforo, días promedio desde registro hasta acuse y alta, y expedientes con evento `cfe_incompleto`. Los datos se leen de la base local; si no hay expedientes se muestra “Aún no hay datos”. En demo, los indicadores ilustrativos se suministran desde `data/mock.ts` (`app/gestor/page.tsx`, `components/GestorInicio.tsx`).
- **Metas del anteproyecto:** las tarjetas de metas del portal del cliente se muestran únicamente en demo, bajo “Metas del proyecto” y con el prefijo “Meta:”. En modo local no se presentan como resultados (`app/portal/PortalClient.tsx`, `app/portal/LocalPortal.tsx`).
- **Carga de la revisión:** el encabezado del detalle distingue “Cargando…” y “No se pudo cargar el avance”, y ofrece “Reintentar” en caso de error (`components/LocalGestorReview.tsx`, `lib/semaforo.ts`).

La secuencia de firma que aplica estos estados está en la **Figura 6**; sus fuentes editables y renderizadas son [`diagramas/figura6-flujo-firma.mmd`](diagramas/figura6-flujo-firma.mmd) y [`diagramas/figura6-flujo-firma.png`](diagramas/figura6-flujo-firma.png). La regla de firma posterior a reprocesar R01/R07 está en `lib/data/gates.ts` y se ejercita en `tests/e2e/corrida-ui-g0-g7.mjs`.

![Figura 6 · Flujo de firma y reproceso de R01/R07](diagramas/figura6-flujo-firma.png)

★ A4: outbox e integración de Zoho. ★ A5: kit reproducible de datos de ensayo. ★ A6: cuentas/correo de presentación. ★ D1: chat cliente–Gestor IDC. ★ D2: gestión de exportación, integridad y respaldo. ★ D3: decisión del servidor del piloto.
