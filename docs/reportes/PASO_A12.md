# Paso A12: clientes en Zoho CRM

Pendiente de revisión del supervisor e integración. La sincronización de clientes está apagada por defecto. Con ella apagada no se encola ni envía CRM, y los envíos existentes de Zoho Projects conservan su comportamiento.

Commits previos al cierre: A12a `a0beebf`, A12b `afc5c6f`. El commit A12c contiene pantallas, simulador, pruebas y documentación.

La versión del aviso es `0.2-borrador`. Al instalar esta versión, los clientes con una aceptación anterior deben aceptar nuevamente el aviso para continuar. La migración 015 añade el estado de sincronización de cada cliente sin modificar las filas existentes.

Para el uso real, **solo la dueña**, después de que IDC y un abogado aprueben el aviso v0.2, debe activar CRM, reconectar Zoho para conceder los permisos nuevos y encender el interruptor. No se conectó ni habilitó CRM real durante este paso.

La cola envía exclusivamente nombre, apellidos, correo, teléfono y folios de expedientes de clientes activos con consentimiento vigente. Una baja añade la etiqueta «Baja en plataforma» sin eliminar el contacto. La interfaz administrativa muestra estados y errores traducidos, no folios ni correos completos.

## Validación

En una copia aislada con `npm ci`, sin `.env.local` y con bloqueo de red externa, pasaron lint, TypeScript, revisión de plantillas, build local y la regresión completa: **1,098 ✅ / 0 ❌** (34 suites con conteo). A12: **18 ✅ / 0 ❌**. Migración 015: **3 ✅ / 0 ❌**. Zoho y el correo usaron exclusivamente simuladores o transporte de archivo.

Las capturas 03, 05, 38 y 39 se regeneraron con datos ficticios a 1366 × 768 y se revisaron visualmente.

## Instancia local

Se verificó un respaldo SQLite consistente antes de aplicar la migración 015: `antes-migracion-015-2026-11-29T07-31-35-136Z.sqlite`, en la carpeta local de respaldos. Tras migrar sin seed: schema 15, 4 usuarios, las 2 filas de outbox y `zoho_user_sync` sin cambios, tabla CRM vacía, ambos interruptores apagados y 84 eventos de bitácora. El build local en OneDrive pasó y `:3140/api/health` respondió HTTP 200 con schema 15.

## Documentación oficial consultada

- [Upsert de registros CRM](https://www.zoho.com/crm/developer/docs/api/v7/upsert-records.html).
- [Añadir etiquetas](https://www.zoho.com/crm/developer/docs/api/v7/add-tags.html) y [quitar etiquetas](https://www.zoho.com/crm/developer/docs/api/v7/remove-tags.html): `ZohoCRM.modules.contacts.ALL` cubre ambas operaciones para contactos.
- [Centros de datos y renovación del token](https://www.zoho.com/crm/developer/docs/api/v7/access-refresh.html).
- [Búsqueda de registros](https://www.zoho.com/crm/developer/docs/api/v7/search-records.html): Search exige además `ZohoSearch.securesearch.READ`; esta implementación no utiliza Search, sino upsert por correo.
