# Paso D1c — Barra superior con iconos

## Estado

Implementación local en la rama `paso-d1c`, basada en `desarrollo` (`a39b536`). El código se registró en el commit `3e73da5`; esta actualización de documentación y capturas queda registrada en su propio commit. Pendiente de revisión y aprobación del supervisor. No hubo push, merge ni despliegue.

## Cambios

- Se replicó en modo claro la barra superior aprobada: campana de notificaciones, mensajes, ayuda y menú de cuenta con iniciales, junto a la fecha y dirección.
- Se conservaron las reglas por perfil: el admin no ve mensajes ni ayuda; Cliente y Gestor IDC sí.
- Se comparten el contador de mensajes y la apertura del chat flotante existente, sin crear un segundo sondeo. Se mantiene la lógica compartida de cierre de sesión.
- Los desplegables permiten interacción por teclado, foco restaurado con Esc, cierre por clic exterior y apertura única.
- Se actualizaron capturas existentes donde aparece la barra superior. Se añadió el estado anterior histórico desde `a39b536` y las capturas nuevas 45–48.
- La barra lateral y el resto de la interfaz y reglas de negocio se conservaron.

## Antes y después

La imagen anterior procede de la captura 44 tal como existía en el commit base `a39b536`; la nueva muestra la campana desplegada para Gestor IDC.

![Barra anterior a D1c](img/d1c-barra-antes.png)

![Barra D1c después del cambio](../reporte/capturas/45-d1c-barra-gestor-notificaciones.png)

## Maqueta no replicada

No se añadieron los botones luna/sol ni EN/ES, y no se aplicó la vista oscura. Sus funciones pertenecen a los pasos M1 e I1; no se muestran controles sin comportamiento y la aplicación permanece en modo claro.

## Archivos

- Interfaz: `components/AppShell.tsx`, `components/NotificationsBell.tsx`, `components/ChatFlotante.tsx`.
- Pruebas y capturas: `tests/e2e/isolated.mjs`, `tests/e2e/supervisor-d1c-barra.mjs`, `tests/e2e/supervisor-d1-demo.mjs`, `tests/e2e/supervisor-a8b-recuperacion.mjs`, `scripts/capturas.ts`.
- Evidencia: capturas renovadas en `docs/reporte/capturas/`, `docs/reportes/img/`.
- Documentación: `docs/reporte/MAPA_PANTALLAS.md`, `docs/reporte/PRUEBAS_RESUMEN.md` y este reporte.

## Validación

- `npm run lint`: ✅
- `npx --no-install tsc --noEmit`: ✅
- `npm run plantillas:check`: ✅
- Build de producción local: ✅
- Build de producción demo: ✅
- Regresión completa: **1,208 ✅ / 0 ❌**, 38 suites con conteo.
- Suite D1c: **25 ✅ / 0 ❌**; modo captura: **27 ✅ / 0 ❌**.
- Suite demo independiente: **15 ✅ / 0 ❌**.
- `npm run capturas`: ✅ 36 PNG verificados.
- `git diff --check`: ✅

Las imágenes 45–47 miden 1366 × 768 y la imagen 48 mide 390 × 844. La captura histórica muestra el estado anterior a D1c; las capturas renovadas de código MFA ocultan el valor temporal.

## Pendientes y límites

- Esperar «Aprobado por supervisor: Paso D1c».
- No tocar `:3140`, la base real ni `.env.local`; no ejecutar migraciones reales.
- No hacer push, merge ni despliegue.
- La fila 0a del tablero externo queda en 🟡 con los hashes locales.
