# 7. Funcionamiento por perfil y pestaña

## Base de lectura

Mapa de la navegación y páginas presentes en `desarrollo` (`d29d462`). No presupone las pantallas A2/A3 que no están integradas en esa rama. Los enlaces de fuente apuntan al código de esta aplicación.

## Figura 3 · Mapa por perfil

Fuente Mermaid: [`diagramas/figura3-pantallas-por-perfil.mmd`](diagramas/figura3-pantallas-por-perfil.mmd).

## Acceso compartido

### Inicio de sesión — `/`

En demo se selecciona un perfil ilustrativo sin validar contraseña; en local se solicitan las credenciales de una cuenta habilitada y, si corresponde, el código MFA. Desde aquí también se puede solicitar registro o recuperación de contraseña. Fuente: [`app/page.tsx`](../../app/page.tsx).

**Qué se puede hacer aquí**
- Iniciar sesión en demo o modo local.
- Completar el desafío MFA cuando se exige.
- Ir al registro y solicitar recuperación de acceso.

### Registro — `/registro`

Formulario público que crea una solicitud pendiente. El registro no habilita por sí solo la cuenta; un Gestor IDC decide si aprobarla. Fuente: [`app/registro/page.tsx`](../../app/registro/page.tsx) y `/api/auth/register`.

**Qué se puede hacer aquí**
- Enviar solicitud de cuenta cliente.
- Consultar el resultado del envío en pantalla.

### Definir/cambiar contraseña — `/definir-contrasena`, `/cambiar-contrasena`

Definir contraseña usa un enlace temporal de un solo uso. El cambio autenticado requiere la contraseña actual y una contraseña nueva de al menos 12 caracteres. Los endpoints no muestran ni devuelven contraseñas. Fuentes: `app/definir-contrasena/`, `app/cambiar-contrasena/` y `lib/auth.ts`.

**Qué se puede hacer aquí**
- Establecer contraseña con un enlace válido.
- Cambiar la contraseña de la propia cuenta.

### Preferencias

Idioma español/inglés y tema claro/oscuro se guardan en el almacenamiento local del navegador (`conecta-prefs`); no son preferencias de cuenta sincronizadas con el servidor. Fuente: [`components/prefs.tsx`](../../components/prefs.tsx).

### Seguridad — `/seguridad`

Pantalla de vinculación TOTP restringida al administrador de seguridad, quien tiene MFA obligatorio. Muestra QR/clave manual durante la configuración y códigos de respaldo una sola vez. No compartir ni capturar el QR o secreto en el reporte. Fuente: [`app/seguridad/page.tsx`](../../app/seguridad/page.tsx), [`components/MfaSetup.tsx`](../../components/MfaSetup.tsx).

**Qué se puede hacer aquí**
- Consultar si MFA está activo.
- Vincular una app Authenticator compatible.
- Confirmar el código y guardar los códigos de respaldo fuera del proyecto.

## Cliente

### Inicio — `/portal`

Muestra el expediente visible del cliente, su avance, captura y requisitos. Las observaciones con visibilidad `interno_idc` se excluyen del objeto que se entrega al portal; el cliente solo recibe las observaciones `cliente`. Fuente: [`app/portal/page.tsx`](../../app/portal/page.tsx), [`app/portal/datos.ts`](../../app/portal/datos.ts).

**Qué se puede hacer aquí**
- Aceptar el aviso de privacidad y completar los datos del expediente.
- Consultar estado, documentos y observaciones visibles.
- Cargar documentos cuando el catálogo y la etapa permiten participación del cliente.

### Formatos CFE — `/portal/formatos`

Lista formatos/documentos vinculados al expediente y expone la carga permitida al cliente. La generación y acciones de firma las controla el flujo IDC, no una firma electrónica del cliente dentro de la página. Fuente: [`app/portal/formatos/page.tsx`](../../app/portal/formatos/page.tsx).

**Qué se puede hacer aquí**
- Consultar formatos y documentos autorizados.
- Subir requisitos cuya integración incluye al cliente.
- Revisar observaciones publicadas para el cliente.

## Gestor IDC (`coordinador_idc`)

### Inicio y revisión — `/gestor`

En modo local, el resumen de proyectos y los pendientes se cargan de expedientes de la base. Los indicadores y la serie temporal siguen siendo datos ilustrativos en el componente; no son métricas reales de desempeño. La revisión local muestra G0–G7, requisitos y el flujo de firma G2. Fuente: [`app/gestor/page.tsx`](../../app/gestor/page.tsx), [`components/GestorInicio.tsx`](../../components/GestorInicio.tsx), [`components/LocalGestorReview.tsx`](../../components/LocalGestorReview.tsx).

**Qué se puede hacer aquí**
- Filtrar proyectos por semáforo y revisar pendientes.
- Dar seguimiento al expediente y a su Gate actual.
- Validar u observar requisitos y justificar “no aplica”.
- Generar formatos y completar el flujo de firma G2 con verificación por otro gestor.

★ A2: formularios de eventos externos en pantalla para G3–G7. ★ A3: indicadores reales y alertas de vigencia, entre otras correcciones visuales.

### Proyectos — `/gestor/proyectos`

Formulario de alta de expediente disponible para el Gestor IDC autenticado. La API ofrece acciones para asignación y corrección de datos de expedientes. Fuente: [`app/gestor/proyectos/page.tsx`](../../app/gestor/proyectos/page.tsx), [`components/AltaProyecto.tsx`](../../components/AltaProyecto.tsx).

**Qué se puede hacer aquí**
- Crear expedientes de interconexión FV en MT.
- Capturar cliente, trámite, tensión y responsable.

### Usuarios — `/gestor/usuarios`

Interfaz de solicitudes de acceso bajo el Gestor IDC; la decisión de aprobación/rechazo se procesa en `/api/coordinator/requests`. No es el panel administrativo de seguridad. Fuente: [`app/gestor/usuarios/page.tsx`](../../app/gestor/usuarios/page.tsx), [`components/AdminUsuarios.tsx`](../../components/AdminUsuarios.tsx).

**Qué se puede hacer aquí**
- Consultar solicitudes pendientes de acceso.
- Aprobar o rechazar solicitudes; el rechazo exige motivo.

## Administrador de seguridad (`admin_seguridad`)

### Inicio — `/admin`

Es una pantalla marcadora. El propio texto indica que la administración integral de bloqueos, sesiones e incidentes corresponde a una fase posterior. Fuente: [`app/admin/page.tsx`](../../app/admin/page.tsx).

**Qué se puede hacer aquí**
- Consultar el aviso de alcance de la fase actual.

### Cuentas — `/admin/usuarios`

Interfaz administrativa de cuentas. La API entrega metadatos de identidad/estado y acciones de seguridad, no expedientes, observaciones ni archivos. Fuente: [`app/admin/usuarios/page.tsx`](../../app/admin/usuarios/page.tsx), `/api/admin/users`.

**Qué se puede hacer aquí**
- Consultar cuentas y su estado.
- Ejecutar acciones administrativas habilitadas en la API.

### Accesos — `/admin/accesos`

Consulta la bitácora/metadatos de actividad con opción de exportación según la interfaz. No es una vista de documentos ni contenido de expedientes. Fuente: [`app/admin/accesos/page.tsx`](../../app/admin/accesos/page.tsx), [`components/AccessLog.tsx`](../../components/AccessLog.tsx).

**Qué se puede hacer aquí**
- Consultar y filtrar eventos de auditoría.
- Exportar metadatos de acceso disponibles.

### Seguridad — `/seguridad`

Permite enrolar MFA TOTP para el administrador. No presenta herramientas de lectura del contenido de expedientes. Fuente: `app/seguridad/page.tsx`.

**Qué se puede hacer aquí**
- Vincular y confirmar MFA.
- Consultar estado de MFA y ver códigos de respaldo en el momento de activación.

## Roles sin una pestaña activa

`gestor_tramites_cfe` permanece en el enum por compatibilidad histórica y redirige a `/gestor`; no tiene pestañas propias en `AppShell`. CFE y UVIE/UIIE no son usuarios con acceso a la aplicación.
