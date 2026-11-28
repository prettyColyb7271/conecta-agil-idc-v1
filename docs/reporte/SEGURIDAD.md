# 9. Seguridad y control

Este resumen describe controles presentes en el código integrado en `desarrollo` en `45253f9`. No es una certificación ni sustituye la revisión del despliegue, del sistema operativo o de la infraestructura.

| Control | Implementación y límites |
|---|---|
| Sesión y roles | En modo local, las contraseñas y roles se verifican en el servidor. Las páginas y los Route Handlers validan sesión, rol y, para expedientes, pertenencia/asignación. La demo no autentica personas. |
| Contraseñas | Se almacenan con `scrypt` y salt aleatorio; la comparación se hace en tiempo constante. Alta de contraseña y cambio autenticado exigen al menos 12 caracteres. **Discrepancia encontrada:** el endpoint de registro acepta 10 caracteres; quedó reportada en `PASO_DOCS.md` y no se cambió código en este paso documental. |
| MFA / OneAuth | TOTP de seis dígitos, compatible con OneAuth y otras aplicaciones Authenticator. `MFA_REQUIRED_ROLES` define los roles obligatorios por entorno. Los códigos de respaldo son de un uso y se almacenan como hash; un paso TOTP ya utilizado no se acepta de nuevo. |
| Secreto MFA | El secreto TOTP se cifra con AES-256-GCM y una clave de entorno. La clave no debe incluirse en repositorios, reportes, capturas ni conversaciones. La rotación de la clave de la base real sigue pendiente antes de crear cuentas reales. |
| Recuperación | Los enlaces son de un solo uso y sus tokens se guardan como hash. El código de recuperación se guarda como hash, vence a los 30 minutos y se agota tras cinco intentos fallidos. Los formularios incluyen honeypot y límites por correo/IP. |
| Límites de recuperación | El límite por correo es de tres solicitudes y por IP de diez por hora. Si la petición no aporta IP, se usa una clave compartida `local`; por ello, el límite puede compartirse en una red local. `x-forwarded-for` solo es confiable detrás de un proxy propio. |
| Auditoría minimizada | Los intentos de cuentas inexistentes conservan correo enmascarado; las IP se truncan y no se almacena `user-agent`. La migración 010 minimizó metadata histórica. La bitácora permite identificar patrones, no bloquear una IP exacta. |
| Contacto protegido | El administrador ve datos enmascarados y puede revelar un campo a la vez con verificación MFA reciente. Se audita qué campo se reveló, no su valor. |
| Bajas | Se conserva el historial y no se borra físicamente la cuenta. No se permite la baja de la propia cuenta ni del último administrador; un Gestor con expedientes activos requiere reasignación previa. |
| Cuatro ojos | Un Gestor no valida su propio documento/escaneo y el cierre final exige otro Gestor IDC distinto de la persona responsable. |
| Privacidad del expediente | El administrador de seguridad consulta metadatos de cuentas y actividad; los endpoints le niegan el contenido de expedientes, requisitos y archivos. Las notas internas IDC tampoco se entregan al portal del Cliente. |
| Integridad documental | Se registran SHA-256, tamaño, MIME y autor; se valida que la ruta de almacenamiento quede dentro de la raíz permitida. La huella detecta cambios, pero no cifra el documento. |
| Ensayos | Los scripts de A5/A6 exigen rutas aisladas para datos demo. Los enlaces personales de prueba se guardan en un archivo privado de la carpeta de demo, no en la salida de consola ni en el repositorio. |
| Cookies y origen | Cookies de sesión `httpOnly`, `sameSite=lax` y `secure` cuando corresponde. Las escrituras sensibles validan el origen permitido. |
| Integración Zoho | La outbox envía metadatos de tareas a Zoho Projects. No envía documentos, RFC, identificaciones ni comentarios internos. Las regresiones utilizan modo archivo y un simulador local, no Zoho real. |

## Figura 8 · Acceso, MFA y recuperación

Fuente Mermaid: [`diagramas/figura8-acceso.mmd`](diagramas/figura8-acceso.mmd). Se recomienda página horizontal para conservar la legibilidad.

![Figura 8 · Acceso, MFA y recuperación](diagramas/figura8-acceso.png)

## Limitaciones conocidas

- La base y los documentos locales no tienen cifrado en reposo implementado por la aplicación.
- No se integró CAPTCHA externo. El ciclo completo de incidentes con responsable, notas y estados tampoco está implementado.
- No hay respaldos automáticos. La gestión operativa de respaldos y almacenamiento sigue pendiente.
- El aviso de privacidad está en versión `0.1-borrador`; IDC debe completar los campos pendientes y obtener revisión legal antes de usarlo con clientes reales.
- El modo demo de Vercel es ilustrativo; no se debe usar para cuentas persistentes ni datos reales.
- El límite por IP puede ser compartido en una red local cuando no se recibe una IP confiable.
