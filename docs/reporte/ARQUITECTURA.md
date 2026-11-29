# 6. Descripción técnica de la plataforma

## Alcance de esta descripción

Este documento describe los pasos hasta A12 en la rama local `paso-a12`, pendiente de revisión; no implica integración ni despliegue. La demo y las pruebas usan datos ficticios. Las funciones que no están implementadas se indican como trabajo futuro.

## 6.1 Tecnologías

Versiones declaradas en [`package.json`](../../package.json). Los rangos con `^` son los permitidos por el manifiesto.

| Componente | Versión declarada | Uso |
|---|---:|---|
| Next.js | `^16.4.6` | Aplicación web, páginas y Route Handlers. |
| React / React DOM | `19.3.0` | Interfaz. |
| TypeScript | `^5` | Tipado de aplicación y scripts. |
| Tailwind CSS | `^4` | Estilos. |
| Node.js `node:sqlite` | Integrado en Node.js; no se fija `engines.node` | Persistencia local SQLite. |
| `pdf-lib` | `^1.17.1` | Lectura, edición y generación de PDF, incluido F-01. |
| `docxtemplater` / `pizzip` | `3.67.5` / `3.1.7` | Generación de formatos DOCX. |
| `qrcode.react` | `^4.2.0` | QR local para vincular MFA; no se incluye en las capturas del reporte. |
| ESLint / `eslint-config-next` | `^9` / `^16.4.6` | Análisis estático. |

## 6.2 Modos y arquitectura

- **Demo (`APP_MODE=demo`):** perfiles ilustrativos y datos de `data/mock.ts`; no autentica a personas ni persiste cuentas como lo hace la instancia local. En esta modalidad el API de registro responde 404. Vercel sirve la demo, no una instalación local persistente para dar de alta usuarios o asignarles roles.
- **Local (`APP_MODE=local`):** usuarios, sesiones, expedientes y permisos se validan en el servidor; SQLite usa `node:sqlite`.
- **Datos locales:** `LOCAL_DATA_DIR` cuando se define; si no, `%LOCALAPPDATA%\ConectaAgil` en Windows. La base es `conecta-agil.sqlite` y los documentos se guardan bajo `documents/`. La aplicación advierte si la carpeta de datos está dentro de OneDrive.
- **Correo:** `EMAIL_TRANSPORT=file` escribe mensajes de prueba en `LOCAL_DATA_DIR\outbox-email`; `resend` usa la API de Resend. Las regresiones fuerzan `file` y credenciales vacías.
- **Zoho Projects:** la outbox conserva eventos por expediente y por usuario. El transporte Archivo escribe JSON locales y API envía tareas a Projects. La sincronización de Gestores IDC es un interruptor independiente, apagado por defecto; requiere transporte API y permisos de usuario. Activarlo o desactivarlo requiere MFA reciente. Cuando está activo, crear/reactivar y dar de baja un Gestor encola su alta o baja en el proyecto; la invitación la envía Zoho al correo de la persona. Las tareas usan el ID de Zoho del Responsable IDC sincronizado; mientras no exista, la tarea queda sin responsable y se reencola al sincronizarlo. La plataforma es la fuente de verdad y la sincronización es de una vía.
- **Datos enviados a Zoho:** metadatos de seguimiento de tareas, como folio, responsable, Gates, estados, fechas y códigos de requisitos. Al sincronizar un Gestor, se envía su correo para agregarlo al proyecto. No se envían archivos, RFC, identificaciones, retroalimentación de CFE ni notas internas.
- **Privacidad:** el aviso es `0.2-borrador`, sujeto a aprobación de IDC y revisión legal. La aceptación conserva la versión del aviso tanto para el expediente como para la solicitud de registro.
- **Almacenamiento:** los archivos se restringen a la raíz configurada y se registra SHA-256, tamaño, MIME y autor. Almacenamiento permite consultar metadatos por folio, revisar integridad y crear respaldos manuales con manifiesto; conserva los últimos siete. La aplicación no cifra los documentos en reposo ni programa respaldos automáticos.
- **Ensayos:** A5 aporta generación de documentos ficticios, semilla/snapshots aislados y capturas automáticas. A6 prepara enlaces personales de un solo uso, válidos 72 horas, y los conserva en un archivo privado dentro de la carpeta de demo; no se imprimen en consola ni se guardan en el repositorio.
- **Zoho CRM:** la outbox envía contactos solo con el interruptor independiente y la API activos, tras comprobar la aceptación vigente; la migración 015 conserva el ID y estado por cliente. El interruptor está apagado por defecto y requiere MFA reciente para cambiarlo. **Zoho Desk** no está configurado.

La **Figura 1** muestra los flujos locales y las salidas externas; se recomienda colocarla en página horizontal para conservar el tamaño de letra. La fuente Mermaid está en [`diagramas/figura1-arquitectura.mmd`](diagramas/figura1-arquitectura.mmd).

![Figura 1 · Arquitectura y salidas de datos](diagramas/figura1-arquitectura.png)

## 6.3 Módulos y rutas de servicio

`lib/auth.ts` gestiona sesiones, roles, contraseñas y MFA; `lib/data/` aplica reglas de expedientes, requisitos y Gates; `lib/db/` contiene SQLite, migraciones y validación de tablas/columnas. Los adaptadores distinguen demo y local. Los Route Handlers vuelven a validar sesión, rol y pertenencia al expediente.

El panel del administrador separa Cuentas (`/admin/usuarios`), Recuperación (`/admin/recuperacion`), Seguridad e incidentes (`/admin/incidentes`), Auditoría (`/admin/accesos`), Integraciones (`/admin/integraciones`), Almacenamiento (`/admin/almacenamiento`) y Configuración (`/admin/configuracion`). Guardar credenciales de integración requiere MFA reciente; los valores no se vuelven a mostrar.

## 6.4 Esquema de datos

El esquema local del código A12 está en versión 15. Las migraciones son:

| Migración | Cambio principal |
|---|---|
| `001_inicial.sql` | Crea usuarios, solicitudes, sesiones, expedientes, asignaciones, requisitos, documentos/versiones, observaciones, Gates, eventos, notificaciones, auditoría y exportaciones; hace append-only la bitácora. |
| `002_catalogo_y_registro.sql` | Amplía el catálogo de requisitos y vincula solicitudes de registro con usuarios y roles solicitados. |
| `003_contrasena_temporal.sql` | Añade la marca de cambio obligatorio de contraseña. |
| `004_flujo_firma_privacidad.sql` | Añade aceptación/versionado de privacidad y relaciones de versión documental para el flujo de firma. |
| `005_password_setup_tokens.sql` | Añade tokens de un solo uso para definir contraseña. |
| `006_plantillas_docx.sql` | Añade el catálogo versionado de plantillas DOCX. |
| `007_paso7_eventos_externos.sql` | Añade estado de flujo documental y amplía eventos externos de instalación/cierre. |
| `008_mfa_seguridad.sql` | Añade MFA, desafíos, códigos de respaldo y solicitudes de recuperación. |
| `009_outbox.sql` | Añade la cola transaccional de eventos para Zoho Projects. |
| `010_audit_events_privacidad.sql` | Minimiza metadata histórica de auditoría: correo enmascarado, IP truncada y sin `user-agent`. |
| `011_privacy_notice_registration.sql` | Conserva en la solicitud de registro la versión del aviso aceptada. |
| `012_a8b_contact_recovery_deactivation.sql` | Añade datos de contacto protegidos, recuperación por código, verificación MFA reciente y soporte de bajas conservando historial. |
| `013_integration_settings.sql` | Añade la tabla de configuración de integraciones administradas desde el panel. |
| `014_zoho_user_sync_outbox.sql` | Extiende la outbox a eventos de expediente y usuario, conservando las filas existentes, y registra el estado de sincronización de Gestores IDC. |
| `015_zoho_crm_contact_sync.sql` | Añade el estado de sincronización y el identificador de contacto CRM por cliente sin alterar las filas anteriores. |

Las tablas centrales incluyen `users`, `sessions`, `expedientes`, `expediente_assignments`, `requirement_catalog`, `expediente_requirements`, `documents`, `document_versions`, `observations`, `gates`, `external_events`, `notifications`, `audit_events`, `outbox`, `zoho_user_sync`, `zoho_crm_contact_sync`, `templates`, `user_mfa`, `mfa_backup_codes`, `password_recovery_requests`, `password_recovery_codes` e `integration_settings`.

## 6.5 Operación y límites

La base local y los documentos viven bajo `LOCAL_DATA_DIR`, fuera de la carpeta de la aplicación. La aplicación no cifra la base ni los documentos en reposo: permisos del sistema operativo, protección del disco y custodia de claves son responsabilidades de operación. Almacenamiento crea respaldos manuales y conserva siete en la carpeta elegida; no hay programación automática. La restauración es un comando offline, no una acción del navegador; el procedimiento está en [`RESPALDOS.md`](../RESPALDOS.md).

Las visitas autorizadas al detalle del expediente se anotan en auditoría sin guardar el contenido consultado. El administrador administra metadatos y seguridad de cuentas, no abre expedientes ni descarga documentos. Las tareas Zoho tampoco incluyen los archivos.

La tarjeta de migración a nube solo dice **Próximamente** y está desactivada. No se implementó almacenamiento remoto ni hay acceso de consola o sistema de archivos desde la web.
