# Paso E1 + E8 — Lista de expedientes, clientes y buscador del gestor

## Estado

Implementado en la rama `paso-e1e8-listas`, desde `paso-s1s2-contacto` (`55c69e4`), en una copia aislada. **No está aprobado** (pendiente de revisión del supervisor). No hubo push, merge, Vercel, `:3140`, base real ni `.env.local`. Sin migración. No se cambió el diseño.

Commits de código y pruebas: `18d9866`, `c3e802d` y `2dfefa8` (los dos últimos solo corrigen la prueba demo). El commit de documentación que los sigue figura en el tablero.

## Qué se hizo

- **«Expedientes» (`/gestor/expedientes`)**: todos los expedientes con filtros por Gate, semáforo, responsable («Mis expedientes» incluido), tensión MT/BT y texto (folio o cliente). Los filtros viven en la URL (sobreviven a recargar y se pueden compartir), hay «Quitar filtros», resumen de conteos y paginación de 25. Atrasados primero. Tabla en computadora y tarjetas en celular. Cada folio abre `/gestor?expediente=<id>`. El semáforo y «Día N de M» reutilizan `semaforoExpediente` y `plazoGate` de B3.
- **«Clientes» (`/gestor/clientes`)**: clientes con sus expedientes y el peor semáforo, con buscador por nombre. No lee ni envía correos ni teléfonos.
- **Buscador (E8)**: campo «Buscar folio o cliente» en la barra del gestor (oculto en celular). Espera 250 ms, desde 2 caracteres, máximo 8 resultados, flechas/Enter/Esc; con un folio exacto, Enter abre el expediente; sin elegir, Enter lleva a la lista filtrada. `GET /api/gestor/buscar` es solo para gestor (403 para los demás), usa consulta parametrizada con `LIKE … ESCAPE`, responde `no-store` y no incluye correos ni teléfonos.
- **Demo**: las dos páginas y el buscador funcionan con 7 filas ficticias (`filasListadoDemo`) sin abrir SQLite.
- `AppShell`: solo se agregan los enlaces «Expedientes» y «Clientes» (gestor) y el buscador.
- Dos arreglos acoplados que encontró la prueba:
  - La revisión del gestor (`LocalGestorReview`) calculaba «Día N de M» sin los días inhábiles configurados, así que difería de la lista y del tablero en 1 día. Ahora recibe `inhabiles` desde `app/gestor/page.tsx`.
  - Al pulsar «Quitar filtros» (navegación del cliente) los campos conservaban el valor anterior; el formulario se remonta con `key` según los filtros.

## Pruebas

- Nueva `tests/e2e/supervisor-e1e8-listas.mjs` (65 ✅; 66 con capturas), registrada en `isolated.mjs` (puerto 3227). Crea los expedientes por la API del gestor y ajusta solo plazos y estados por SQL.
- `supervisor-d1-demo.mjs` suma 3 comprobaciones (21 → 24 ✅ en la regresión): buscador, «Expedientes» y «Clientes» en demo sin SQLite.
- D1c (25), M1 (63), S1S2 (47) y E7 (29) siguen en verde sin cambios.

## Verificación

Lint, `tsc`, `plantillas:check`, build local y build demo en exit 0. Regresión completa en copia aislada sin `.env.local` (`npm run test:e2e:isolated`, con build local previo):

**1,451 ✅ / 0 ❌ en 44 suites con conteo.** E1E8 65, demo 24, M1 63, S1S2 47, E7 29, D1c 25, B3 20, migración 017 10, chat 61.

Intentos previos descartados (logs `regresion-e1e8-intento*.log`): el 1.º y el 3.º fallaron solo en la prueba demo recién escrita (buscaba un cliente que no existe en los datos ficticios y luego un selector que tomaba una `<option>`), y el 2.º se ejecutó sin recompilar el build local tras el demo. Fueron errores de la prueba o del procedimiento, no del código.

## Capturas

61 (Expedientes con filtro por semáforo), 62 (Clientes), 63 (buscador con resultados) y 64 (Expedientes en celular) en `docs/reporte/capturas/`, con **datos ficticios**.

## Pendiente

Revisión del supervisor. Los filtros no incluyen BT real porque el piloto solo admite MT (el filtro BT se probó con un expediente ficticio).
