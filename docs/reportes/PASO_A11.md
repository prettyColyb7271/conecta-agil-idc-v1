# Paso A11 · Sincronización de Gestores IDC con Zoho Projects

## Alcance y resultado

A11 se implementó en la rama local `paso-a11`, creada desde `desarrollo` en `23deb80`. El código quedó en el commit `4aeab6c`; el paso sigue pendiente de aprobación del supervisor y no se hizo push, merge ni despliegue. A12 no se inició.

La integración agrega sincronización optativa de Gestores IDC como usuarios del proyecto Zoho Projects y asignación del responsable a tareas de Gates:

- El interruptor de sincronización inicia apagado. Desactivado, las ocho tareas conservan el cuerpo anterior; la suite compara ambos cuerpos.
- Activarlo exige OneAuth reciente, conexión API y los permisos de usuario completos. Si Zoho no devuelve esos permisos, la pantalla informa que hay que reconectar.
- Altas, bajas y cambios de responsables se procesan por outbox. El estado de la cuenta en Zoho se muestra en Cuentas, con el correo enmascarado.
- Los expedientes activos se vuelven a encolar al sincronizar un Gestor o al cambiar la persona responsable. Si no existe todavía un ID de usuario Zoho, se limpia la asignación previa de las tareas.
- La sincronización está disponible solo en modo local; el modo demo no puede modificar integraciones.

## Zoho, datos y límites conocidos

Se consultaron las referencias oficiales:

- [Zoho Projects Users API](https://www.zoho.com/projects/help/rest-api/users-api.html): scopes `ZohoProjects.users.READ`, `ZohoProjects.users.CREATE` y `ZohoProjects.users.DELETE`; altas y búsquedas usan correo y rol.
- [Zoho Projects Tasks API](https://www.zoho.com/projects/help/rest-api/tasks-api.html): asignación de tarea mediante `person_responsible`; `"0"` retira el responsable.

Los scopes previos de portales, proyectos y tareas permanecen (`ZohoProjects.portals.READ`, `ZohoProjects.projects.READ`, `ZohoProjects.tasks.ALL`). Hay una discrepancia entre el índice y el detalle de la documentación oficial sobre la ruta DELETE de usuarios; el código sigue la ruta elegida por la implementación, pero se debe confirmar esa discrepancia antes de habilitar la sincronización con Zoho real. El límite de usuarios del plan de la cuenta tampoco está confirmado.

Al activar la opción con Zoho real, la invitación puede llegar a la dirección de correo del Gestor. No se enviaron invitaciones reales en este paso. Las pruebas usan un simulador local, bloquean el egreso externo y no envían correo ni llaman a Zoho o Resend. No se inspeccionó ni imprimió `.env.local`.

## Migración y base local

La migración `014_zoho_user_sync_outbox.sql` amplía la outbox para distinguir entidades `expediente` y `usuario`, conserva los campos y filas preexistentes y crea `zoho_user_sync`. No se ejecutó `db:seed`.

Antes de migrar se detuvo únicamente el proceso que servía `:3140` y se creó el respaldo:

`%LOCALAPPDATA%\ConectaAgil\respaldos\antes-migracion-014-20261128-185305.sqlite`

Se guardaron también los sidecars SQLite existentes. Tras `npm run build` en modo local y `npm run db:migrate`, la base quedó en schema 14. Las dos filas anteriores de outbox conservaron exactamente los mismos campos y valores (comparación SHA-256 sin mostrar payloads); siguen los 4 usuarios y 59 eventos de auditoría. `zoho_user_sync` e `integration_settings` tienen 0 filas, por lo que la sincronización sigue apagada. La comprobación de claves foráneas dio 0 violaciones.

`npm run start:local` quedó activo en `:3140`. `/api/health` responde HTTP 200, modo `local`, schema 14; la respuesta reporta 4 usuarios, 59 eventos de auditoría, 2 filas en outbox, 0 estados de sincronización Zoho y 0 integraciones guardadas.

## Validación aislada

La regla 2 se ejecutó en una copia aislada con `npm ci`; no contenía `.env.local`. El build local, las pruebas y lint terminaron antes del commit de código.

| Comprobación | Resultado |
|---|---:|
| `npm run lint` | ✅ |
| `npx --no-install tsc --noEmit` | ✅ |
| `npm run plantillas:check` | ✅ |
| `npm run build` en modo local | ✅ |
| `npm run test:e2e:isolated` | ✅ 31 suites con conteo: **1,039 ✅ / 0 ❌** |
| `migration-014-with-data` | ✅ 4 / 0 |
| `supervisor-a11-zoho-usuarios` | ✅ 17 / 0 |
| `supervisor-a4` / `supervisor-zoho-api` | ✅ 126 / 0; ✅ 54 / 0 |

La regresión mantiene cubiertas la recuperación del cliente 8d y la recuperación A8b. El desglose de las 31 suites está en [PRUEBAS_RESUMEN.md](../reporte/PRUEBAS_RESUMEN.md).

Las capturas ficticias [a11-integraciones-gestores.png](../reporte/capturas/a11-integraciones-gestores.png) e [a11-cuentas-zoho.png](../reporte/capturas/a11-cuentas-zoho.png) miden 1366 × 768. Se revisó que los correos estén enmascarados y que no aparezcan secretos, enlaces de contraseña ni códigos.

## Archivos y documentación

- Implementación: `app/admin/integraciones`, `app/api/admin/integraciones`, `app/api/admin/users`, `components/AdminUsuarios.tsx`, `lib/integrations`, `lib/zoho`, `lib/db/schema.ts` y `lib/db/sqlite-runtime.ts`.
- Migración y regresión: `lib/db/migrations/014_zoho_user_sync_outbox.sql`, suite A11, pruebas de migración 014 y fixtures de regresión actualizados para schema 14.
- Documentación del reporte: `ARQUITECTURA.md`, `SEGURIDAD.md`, `MAPA_PANTALLAS.md` y `PRUEBAS_RESUMEN.md`; capturas A11 nuevas.

## Commits y pendientes

- `4aeab6c` — sincronización de Gestores IDC y asignación de tareas mediante Zoho Projects.
- Sin push ni merge; `desarrollo`, GitHub, Vercel y `main` no se modificaron.
- Pendiente la revisión y aprobación del supervisor. Antes de habilitar Zoho real, confirmar la ruta DELETE y el límite de usuarios del plan. No iniciar A12 hasta la aprobación e integración de A11.
