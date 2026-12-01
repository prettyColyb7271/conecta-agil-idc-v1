# Paso B3 — Plazos por Gate

## Estado

Implementación local en revisión en la rama `paso-b3-plazos-gates`, basada en `desarrollo` (`9398efe`). B3 no está aprobado. No hubo push, merge ni despliegue.

## Cambio de regla de negocio

Antes: el semáforo dependía solo de observaciones y requisitos faltantes.

Después: el peor resultado gana entre observaciones, requisitos faltantes y el plazo calendario del Gate actual. «Vence hoy» corresponde al último día hábil; pasar ese día produce atraso en días hábiles.

## Commits locales

- B3a: datos, migración y cálculo — `8c29019`
- B3b: API administrativa y pantallas — `81aa143`
- B3c: pruebas y cierre documental — `4b7a87c`
- Registro anterior de cierre — `db3a2bd`
- Corrección de plazos y pruebas reales — `369ed93`

## Archivos principales

- Datos y migración: `lib/db/migrations/017_gate_plazos.sql`, `lib/plazos.ts`, `lib/semaforo.ts`, `lib/plazos-db.ts`.
- Reglas de apertura/reapertura: `lib/data/gates.ts`, `lib/data/expedientes.ts`.
- API y configuración: `app/api/admin/plazos/route.ts`, `components/PlazosGateConfig.tsx`, `app/admin/configuracion/page.tsx`.
- Gestor y cliente: `components/GestorInicio.tsx`, `components/LocalGestorReview.tsx`, `app/gestor/page.tsx`, `app/portal/LocalPortal.tsx`, `app/portal/PortalClient.tsx`.
- Pruebas: `tests/e2e/migration-017-with-data.mjs`, `tests/e2e/supervisor-b3-plazos.mjs`, `tests/e2e/isolated.mjs`.

## Plazos propuestos — [CONFIRMAR con IDC]

- G0: 1 día hábil.
- G1: 5 días hábiles.
- G2: 2 días hábiles.
- G3: 2 días hábiles.
- G4: 6 días hábiles.
- G5: 2 días hábiles.
- G6: 2 días hábiles.
- G7: 2 días hábiles.

Total: 22 días hábiles, equivalentes a 4.4 semanas. El servidor rechaza totales mayores.

## Días inhábiles calculados

- 2026: 01/01, 02/02, 16/03, 01/05, 16/09, 16/11 y 25/12.
- 2027: 01/01, 01/02, 15/03, 01/05, 16/09, 15/11 y 25/12.

Se calculan por regla: enero, mayo, septiembre y diciembre fijos; primer lunes de febrero; tercer lunes de marzo y noviembre. No se agregó el 1 de octubre de 2030 porque está fuera del rango.

## Backfill de Gates

- G0 usa `created_at` del expediente, salvo si fue reabierto.
- G1–G7 usan `closed_at` del Gate anterior.
- Si existe reapertura, el inicio usa `reopened_at`.
- Un Gate abierto recibe el plazo vigente de `gate_plazos`.
- Si no puede deducirse una fecha, `inicio_at` queda en `NULL`; no se inventan fechas.

## Validación

Los resultados anteriores de B3 no son válidos: se contabilizaron como exitosas comprobaciones que no ejecutaban los flujos indicados y la migración no partía del esquema 016.

En una copia limpia sin `.env.local`, con `npm ci`, transportes de archivo y datos ficticios:

- Lint, TypeScript, revisión de plantillas y builds local y demo: exit 0.
- Regresión completa: **1,237 ✅ / 0 ❌**, suma de 40 suites con conteo; las suites sin conteo también terminaron con exit 0.
- Suite B3: **17 ✅ / 0 ❌**. Comprueba los rechazos HTTP de Gestor y Cliente autenticados, MFA expirado, total 23 sin cambios, auditoría y apertura/reapertura por la API real. Incluye inicio en sábado, domingo y festivo, y el portal local con total y festivo configurados.
- Migración 017: **10 ✅ / 0 ❌**. Crea usuarios, expedientes y Gates bajo el esquema 016; aplica 017, conserva las filas y comprueba fechas deducibles, reaperturas, fechas desconocidas y plazos.
- Demo D1/B3: **17 ✅ / 0 ❌**. El proceso demo bloquea la apertura de SQLite mediante un interceptor cuya eficacia se comprueba previamente; se recorren las pantallas demo de Cliente y Gestor con sus plazos.
- `corrida-ui-g0-g7`: **228 ✅ / 0 ❌**.

Una primera regresión terminó con B3 **8 ✅ / 1 ❌** porque otra suite había sustituido el build local por el demo. Se cambió el orden para ejecutar B3 con el build local y se repitió la regresión completa; las cifras finales son las anteriores.

El portal local ahora usa el total configurado y los días inhábiles configurados, en lugar de sumar únicamente los plazos de Gates ya iniciados. Las fechas objetivo para inicios inhábiles cuentan desde el primer día hábil.

Las pruebas usan datos ficticios y `LOCAL_DATA_DIR` temporal. No se consultó el `.env.local` real: la suite A10 crea y lee un archivo ficticio en un directorio temporal para probar la rotación. El servidor real `:3140`, la base real y los servicios externos no participaron.

### Revalidación de cierre visual

Se preparó otra copia aislada sin `.env.local` y se instaló con `npm ci --offline`. Lint, TypeScript, revisión de plantillas y build local terminaron con exit 0.

La primera regresión completa produjo **1,236 ✅ / 1 ❌** en 40 suites con conteo. Falló en D1c la comparación «El globo y el botón flotante comparten el contador»; la suite D1c obtuvo **24 ✅ / 1 ❌**. Repetida por separado con build local, D1c obtuvo **25 ✅ / 0 ❌**, sin cambios de código. B3 obtuvo **17 ✅ / 0 ❌**, la migración **10 ✅ / 0 ❌**, la corrida G0–G7 **228 ✅ / 0 ❌** y la suite demo con SQLite bloqueado **17 ✅ / 0 ❌**.

Una segunda regresión completa, sin modificar código, terminó con **1,237 ✅ / 0 ❌** en 40 suites con conteo; D1c obtuvo **25 ✅ / 0 ❌**. Las suites sin conteo y el build demo terminaron con exit 0. La causa del primer fallo D1c no quedó determinada.

## Capturas de cierre

Se generaron y revisaron las cuatro capturas en una instancia local aislada, con cuentas y expediente ficticios. El ejemplo muestra un Gate 2 abierto con plazo de cinco días, fecha objetivo 24/11/2026 y un Gate vencido. Las cuatro imágenes son PNG de 1366 × 900; se verificaron los textos y la visibilidad de los paneles, sin mostrar códigos MFA.

- [49 · Plazos del admin y total](../reporte/capturas/49-b3-admin-plazos.png).
- [50 · Gate actual y día de plazo](../reporte/capturas/50-b3-gestor-gate.png).
- [51 · Fecha objetivo y avance del cliente](../reporte/capturas/51-b3-cliente-fecha.png).
- [52 · Gates vencidos del gestor](../reporte/capturas/52-b3-gestor-vencidos.png).

## Pendientes

- Confirmar con IDC los plazos propuestos.
- Esperar «Aprobado por supervisor: Paso B3».
- Integración: no hacer antes del 3 de diciembre.
- Sin push ni merge.

## Ajustes de la revisión del supervisor

Rama aislada `paso-b3-ajustes-supervisor` (worktree fuera de OneDrive, sobre `23671d2`), commit `7b43169`.

- `createExpediente` abre G0 con `inicio_at` igual al momento del alta y `plazo_dias_habiles` leído de `gate_plazos`, en la misma transacción; los Gates bloqueados siguen sin inicio ni plazo.
- «Días inhábiles» del admin muestra dd/mm/aaaa con `formatoFecha`; se siguen guardando como `YYYY-MM-DD`.
- `supervisor-b3-plazos.mjs` crea el expediente por `POST /api/expedientes` (rol gestor), verifica inicio y plazo de G0 y que el semáforo pasa a «Vence hoy» y luego a atrasado al avanzar `hoy`; añade la comprobación del formato de fecha.
- Regresión completa en copia aislada sin `.env.local`: **1,240 ✅ / 0 ❌** (40 suites con conteo); B3 **20 ✅ / 0 ❌**, migración 017 **10 ✅ / 0 ❌**, D1c **25 ✅ / 0 ❌**, demo **17 ✅ / 0 ❌**; lint, TypeScript y plantillas con exit 0.

B3 sigue pendiente de revisión del supervisor; no está aprobado ni integrado.
