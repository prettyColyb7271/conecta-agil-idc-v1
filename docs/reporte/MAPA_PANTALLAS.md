# 7. Funcionamiento por perfil y pestaña

## Base de lectura

Este mapa describe la aplicación hasta I1 en la rama local `paso-i1-ingles`, pendiente de revisión del supervisor. No está aprobada ni integrada. La demo es ilustrativa; para cuentas persistentes y expedientes locales se necesita `APP_MODE=local`.

En la rama local B3, pendiente de revisión, se agregan plazos al portal, al inicio y revisión del Gestor y a la configuración del admin. Las capturas 49–52 muestran estas pantallas con datos ficticios.

## Figura 3 · Pantallas por perfil

Fuente editable: [`diagramas/figura3-pantallas-por-perfil.mmd`](diagramas/figura3-pantallas-por-perfil.mmd).

![Figura 3 · Pantallas actuales por perfil](diagramas/figura3-pantallas-por-perfil.png)

## Acceso compartido

| Ruta | Función y alcance |
|---|---|
| `/` | Inicio de sesión en local; en demo permite seleccionar un perfil ilustrativo. |
| `/registro` | Solicitud pública de cuenta Cliente. En local queda pendiente de revisión; en demo el API no la persiste y responde 404. |
| `/recuperar` | Solicita recuperación con respuesta pública genérica. |
| `/recuperar/codigo` | Valida un código de un solo uso y permite cambiar la contraseña. |
| `/api/contacto` | API pública (solo lectura) con teléfono, WhatsApp, correo y horario de IDC para el pie, Ayuda y el chat del cliente. Entrega vacío hasta que IDC proporcione los datos. |
| `/definir-contrasena` | Define contraseña desde un enlace temporal de un solo uso. |
| `/cambiar-contrasena` | Cambia la contraseña de la propia cuenta autenticada. |
| `/privacidad` | Aviso versionado `0.2-borrador`; aún requiere confirmaciones de IDC y revisión legal. |
| `/seguridad` | **Mi seguridad** para Cliente, Gestor IDC y administrador: vinculación y estado de MFA. |

El menú del Cliente también incluye un enlace al aviso de privacidad. El registro no habilita una cuenta automáticamente; la solicitud se revisa en la instancia local.

En las pantallas autenticadas, la barra superior presenta notificaciones, mensajes y ayuda cuando corresponden al perfil, selector de idioma, tema y menú de cuenta con iniciales. La fecha y la dirección se conservan; el modo claro sigue siendo el predeterminado. Las imágenes 45–48 muestran la barra por perfil y en celular.

## Cliente

Menú: **Inicio · Mensajes · Formatos CFE · Mi cuenta · Mi seguridad**.

| Ruta | Qué permite |
|---|---|
| `/portal` | Consultar expediente y avance, aceptar el aviso, completar datos y ver requisitos/observaciones para el cliente. Muestra las metas del programa en local y demo, aun sin expediente; no recibe notas internas IDC. El botón flotante permanece disponible en las pantallas del Cliente, excepto en la vista completa de Mensajes. |
| `/portal/mensajes` | Vista completa: en local, elegir un expediente propio y conversar con IDC; en demo, conversar con el ejemplo guardado en el navegador. La ventana flotante se oculta en esta ruta. Imágenes 40 y 43 muestran el chat flotante abierto en escritorio y celular. |
| `/portal/formatos` | Consultar documentos y formatos, aportar los archivos permitidos y revisar el reproceso CFE con los 11 documentos en orden. |
| `/cuenta` | Consultar/actualizar datos de contacto propios. |
| `/seguridad` | Consultar o administrar MFA propio según las reglas del rol. |

El aviso de vigencia aparece cuando corresponde hasta cerrar Gate 6. En modo local, una nota identifica las cifras como metas del reto, no resultados del expediente.

## Gestor IDC

Menú: **Inicio · Mensajes · Proyectos · Usuarios · Mi cuenta · Mi seguridad**.

| Ruta | Qué permite |
|---|---|
| `/gestor` | Ver metas del reto, indicadores calculados con datos locales y una gráfica mensual desplazable de registros, cierres y reportes CFE; abrir el detalle, revisar requisitos y registrar eventos de Gate. En demo la gráfica semanal es ilustrativa. El chat flotante da acceso a «Mis clientes» y «Todos»; el acceso «Ir» de pendientes abre la conversación correspondiente. |
| `/gestor/mensajes` | Vista completa de conversaciones sin mostrar su contenido y enlaces a la revisión del expediente; en demo lista tres clientes ficticios del navegador. El botón flotante se oculta en esta ruta. Imágenes 41 y 42 muestran la lista y la conversación flotante con respuesta rápida. |
| `/gestor/proyectos` | Crear expediente y asignar Cliente y responsable Gestor IDC. |
| `/gestor/expedientes` | Lista de todos los expedientes con filtros (Gate, semáforo, responsable, «Mis expedientes», MT/BT, folio o cliente) que viven en la URL; atrasados primero; tabla en computadora y tarjetas en celular; cada folio abre la revisión. Funciona en demo con datos ficticios. Imágenes 61 y 64. |
| `/gestor/clientes` | Clientes con sus expedientes y el peor semáforo, con buscador por nombre; no muestra correos ni teléfonos. Imagen 62. |
| `/gestor/reportes` | Reportes del coordinador: resumen, expedientes por Gate, tiempo por Gate contra plazo, retrasos y total contra la meta de 22 días hábiles; botón de impresión a PDF. Imágenes 65 y 66. |
| `/api/gestor/reportes/csv` | Descarga CSV del reporte (solo coordinador, sin datos personales). |
| `/api/gestor/buscar` | Solo gestor (403 para otros roles): busca por folio o cliente (mín. 2 caracteres, máx. 8 resultados) sin correos ni teléfonos; alimenta el buscador de la barra (imagen 63). |
| `/gestor/usuarios` | Revisar solicitudes de acceso y aprobar/rechazar solicitudes de Cliente con motivo. |
| `/cuenta` | Consultar/actualizar datos de contacto propios. |
| `/seguridad` | Vincular o administrar MFA propio; se muestra como **Mi seguridad**. |

La revisión del expediente registra la apertura en auditoría sin guardar su contenido. Presenta Gate 1–8 con nombre, validación por cuatro ojos, firma, reproceso selectivo, alertas de oficio y los eventos externos que corresponden. Durante la carga diferencia “Cargando…” y “No se pudo cargar el avance”, con “Reintentar”.

## Administrador de seguridad

Menú final: **Inicio · Cuentas · Recuperación de acceso · Seguridad e incidentes · Auditoría · Integraciones · Almacenamiento · Configuración · Mi seguridad**.

| Ruta | Qué permite |
|---|---|
| `/admin` | Ver tarjetas de cuentas activas, cobertura MFA, alertas, fallos Zoho y métricas agregadas de mensajes; gráficas de inicios de sesión y envíos diarios de 14 días, y cuentas por rol y estado. Solo muestra metadatos agregados, sin folios ni datos del cliente; en demo los datos son de ejemplo. |
| `/admin/usuarios` | Crear Clientes y administradores de respaldo con enlaces de un solo uso, filtrar cuentas, exportar CSV enmascarado, revisar sesiones y eventos por cuenta, editar datos con OneAuth reciente y consultar/sincronizar el estado de Gestores en Projects y de clientes en CRM; no muestra folios de CRM ni contenido de expedientes. |
| `/admin/recuperacion` | Atender solicitudes y ejecutar las acciones de recuperación permitidas por rol. |
| `/admin/incidentes` | Revisar alertas derivadas de la bitácora y aplicar acciones de seguridad disponibles. El ciclo completo con responsable, notas y estados de incidente no está implementado. |
| `/admin/accesos` | Consultar, filtrar y exportar metadatos de auditoría; el menú lo nombra **Auditoría**. |
| `/admin/integraciones` | Configurar Zoho Projects y Resend, probar conexión, cambiar transporte y habilitar opcionalmente la sincronización de Gestores en Projects y clientes en CRM. Los interruptores requieren MFA reciente y sus permisos respectivos; CRM requiere además aprobación del aviso. En demo es solo lectura. Las imágenes 38 y 39 muestran el interruptor CRM y el estado por cliente con datos ficticios. |
| `/admin/almacenamiento` | Consultar espacio y metadatos por folio, revisar integridad y crear/verificar respaldos manuales. No muestra rutas de documentos ni contenido; el admin puede editar el destino de respaldos. No ofrece restauración web; migrar a nube aparece desactivado como **Próximamente**. |
| `/admin/configuracion` | Consultar estado del servidor y metadatos de configuración; es de solo lectura. |
| `/admin/configuracion` | También administra «Plazos por Gate» y «Días inhábiles». El total máximo es 22 días hábiles y los cambios requieren MFA reciente. |
| `/seguridad` | **Mi seguridad** del administrador, incluido MFA obligatorio cuando así lo indique la configuración. |

La matriz de roles y los permisos están implementados en el servidor. No hay botón para cambiar roles: se da de baja la cuenta y se crea otra con el rol correcto, conservando el historial. Crear o reactivar un administrador y editar datos requiere OneAuth reciente; se permiten hasta tres administradores activos. No hay acceso administrativo al contenido documental.

## Rol histórico

`gestor_tramites_cfe` se conserva por compatibilidad, pero no es un perfil operativo activo ni tiene un menú de trabajo propio. CFE y UVIE/UIIE tampoco tienen cuentas en la plataforma.

## Límite del despliegue demo

El registro en Vercel funciona como pantalla de la demo, pero el API de registro responde 404 en `APP_MODE=demo`; no crea cuentas persistentes. Por lo tanto, el administrador no puede asignar allí un rol a una cuenta recién registrada. La creación y aprobación de cuentas requieren una instancia local que use base persistente.

El chat demo es ilustrativo: usa solo el almacenamiento de cada navegador, con conversaciones precargadas compartidas entre los perfiles seleccionados en ese navegador. El Gestor IDC ve tres clientes ficticios; el Cliente solo ve su expediente de ejemplo. No utiliza las rutas de chat del servidor, SQLite ni correos reales; el selector de perfil no proporciona seguridad. Si el almacenamiento falla, muestra el ejemplo en solo lectura. Las capturas 40–44 corresponden al chat D1b y las 45–48 a la barra D1c, verificadas en una copia aislada.

## Modo oscuro (paso M1)

Todas las pantallas con barra superior (cliente, gestor, admin y `gestor_tramites_cfe`) incluyen un botón luna/sol junto a la ayuda (o a la campana en admin y CFE). El modo claro es el predeterminado, incluso con el sistema operativo en oscuro; la preferencia se guarda en `localStorage` (`conecta-tema`). El login, el registro y el aviso de privacidad conservan su propio modo y no cambian. El QR de OneAuth y los códigos de respaldo siguen en blanco. Capturas 53–56.

## Selector de idioma (paso I1)

En todos los perfiles autenticados, EN/ES está en la barra a partir de 640 px y en el menú de iniciales por debajo de ese ancho. Cambia la preferencia y la cookie `conecta-idioma`, conserva el tema actual y actualiza las pantallas servidor. La aplicación abre en español por defecto; el login conserva su selector de idioma independiente. En móvil, la fecha y la hora permanecen legibles a 390 px. Capturas 67–70 muestran gestor, cliente con chat, plazos del admin y menú móvil con datos ficticios.
