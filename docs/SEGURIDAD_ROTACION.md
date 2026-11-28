# Rotación de credenciales locales

Este procedimiento es para la dueña del proyecto. No compartas valores de `.env.local` por chat, correo, capturas ni commits. Usa únicamente cuentas ficticias para verificar cambios y nunca ejecutes scripts de rotación contra una copia de validación que contenga datos reales.

## Bitácora de accesos: minimización de datos

La bitácora guarda solo lo necesario para detectar y revisar intentos de acceso:

- Si el evento tiene una cuenta asociada (`actor_id`), no conserva un correo en `metadata_json`; la pantalla identifica la cuenta por su nombre.
- Si la cuenta no existe, conserva el correo enmascarado con `maskEmail` para reconocer intentos repetidos sin exponer la dirección completa.
- La dirección IP se trunca con `truncateIp`. No se guarda ni se muestra el `user-agent`.
- La migración 010 minimiza del mismo modo los eventos históricos, cambiando únicamente `metadata_json`; preserva los demás campos de la bitácora y sus eventos.

Esta decisión aplica el principio de minimización de datos personales para el piloto. El costo aceptado es que la bitácora no permite bloquear una IP exacta; si se necesita ese control, se configura en el firewall o el proxy, no se conserva la dirección completa en la bitácora.

## Clave de cifrado MFA

La rotación re-cifra los secretos TOTP existentes con un IV nuevo por usuario y también los secretos de Zoho/Resend guardados en Integraciones. Mantiene el vínculo de OneAuth, `last_used_step` y los códigos de respaldo. Antes de actualizar la base, el script crea una copia en `LOCAL_DATA_DIR\respaldos\` con el nombre `antes-rotacion-mfa-<fecha>.sqlite`.

1. Detén el proceso local de Conecta Ágil en `:3140`.
2. Desde `09_MAIN_CODE_V1\Conecta-agil-fase1`, ejecuta `npm run mfa:nueva-clave`. Copia la única línea directamente a `.env.local`; no la pegues en el chat ni la guardes en el repositorio.
3. En `.env.local`, mueve el valor actual de `MFA_ENCRYPTION_KEY` a `MFA_ENCRYPTION_KEY_ANTERIOR` y asigna la nueva clave a `MFA_ENCRYPTION_KEY`. No cambies otras variables.
4. Ejecuta `npm run mfa:rotar-clave`. La salida solo informa cuántos secretos se re-cifraron. Si falla, no continúes ni arranques la aplicación: conserva el respaldo y revisa la configuración local sin compartir sus valores.
5. Si la rotación terminó correctamente, elimina `MFA_ENCRYPTION_KEY_ANTERIOR` de `.env.local` y guarda el archivo.
6. Arranca con `npm run start:local` y comprueba el inicio de sesión del administrador con OneAuth. El vínculo existente debe seguir funcionando; no hace falta volver a vincular MFA.
7. Conserva el respaldo en un lugar protegido hasta confirmar el acceso. Si la rotación terminó pero el acceso falla, detén la aplicación, restaura la base desde el respaldo correspondiente y vuelve a configurar la clave anterior como `MFA_ENCRYPTION_KEY` antes de iniciar. No combines una base re-cifrada con la clave anterior.

No ejecutes `db:seed` durante este procedimiento. Nunca ejecutes `mfa:rotar-clave` contra la base real como parte de una prueba automatizada.

## Zoho Projects y Resend desde Integraciones

En modo local, el administrador configura ambos servicios en **Integraciones**. Solo se escriben claves; después de guardarlas, la interfaz muestra estado, fecha y responsable, no el valor. Los secretos de plataforma se cifran con AES-256-GCM y una subclave HKDF derivada de `MFA_ENCRYPTION_KEY` (`conecta-integraciones`). Los cambios requieren OneAuth reciente y se registran en la bitácora por nombre de campo, sin el valor.

- **Zoho Projects:** crea un Self Client y un código de autorización con los scopes que muestra la pantalla. Pega Client ID, Client Secret y código; luego detecta y prueba portal/proyecto antes de habilitar el transporte API. No revoques el token anterior desde Zoho: en un Self Client eso puede invalidar también el nuevo. La configuración guardada se aplica sin reiniciar; si no hay valor de plataforma, se usa la variable de servidor como alternativa.
- **Resend:** pega la clave, remitente y correo de prueba. El mensaje de prueba se envía al destinatario guardado. Mientras no haya un dominio verificado en Resend, la cuenta del proveedor puede limitar los destinatarios.
- **Transporte:** mantén Archivo salvo que la dueña autorice una conexión real. Las pruebas automatizadas usan simuladores locales y bloquean solicitudes a servicios externos. La demo de Vercel no permite editar secretos.

No pegues valores en la bitácora, capturas, commits, reportes ni conversaciones. La pantalla no es una consola del servidor y no permite abrir documentos de clientes. Consulta [RESPALDOS.md](RESPALDOS.md) para el procedimiento de copias y restauración.
