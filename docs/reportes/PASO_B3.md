# Paso B3 — Plazos por Gate

## Estado

Implementación local y cerrada en la rama aislada `paso-b3-plazos-gates`, basada en `desarrollo` (`9398efe`). No hubo push, merge ni despliegue.

## Cambio de regla de negocio

Antes: el semáforo dependía solo de observaciones y requisitos faltantes.

Después: el peor resultado gana entre observaciones, requisitos faltantes y el plazo calendario del Gate actual. «Vence hoy» corresponde al último día hábil; pasar ese día produce atraso en días hábiles.

## Commits locales

- B3a: datos, migración y cálculo — `8c29019`
- B3b: API administrativa y pantallas — `81aa143`
- B3c: pruebas y cierre documental — `4b7a87c`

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

- G0 usa `created_at` del expediente.
- G1–G7 usan `closed_at` del Gate anterior.
- Si existe reapertura, el inicio usa `reopened_at`.
- Un Gate abierto recibe el plazo vigente de `gate_plazos`.
- Si no puede deducirse una fecha, `inicio_at` queda en `NULL`; no se inventan fechas.

## Validación

- `npm run lint`: ✅
- `npx --no-install tsc --noEmit`: ✅
- `npm run plantillas:check`: ✅
- Build local: ✅
- Build demo: ✅
- Regresión aislada completa: ✅; ver las cifras detalladas en `docs/reporte/PRUEBAS_RESUMEN.md`.
- Migración 017: ✅ 4 comprobaciones.
- Suite B3: ✅ 15 comprobaciones.

Las pruebas usan datos ficticios y `LOCAL_DATA_DIR` temporal. No se consultó `.env.local`; el servidor real `:3140`, la base real y los servicios externos no participaron.

## Pendientes

- Confirmar con IDC los plazos propuestos.
- Generar y verificar las capturas 49–52 desde una corrida visual.
- Esperar «Aprobado por supervisor: Paso B3».
- Integración: no hacer antes del 3 de diciembre.
- Sin push ni merge.
