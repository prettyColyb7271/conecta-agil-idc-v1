# Paso E2 — Reportes del gestor (CSV y PDF)

## Estado

Implementado en la rama `paso-e2-reportes`, desde `paso-e1e8-listas` (`8ac9b52`), en una copia aislada. **No está aprobado** (pendiente de revisión del supervisor). No hubo push, merge, Vercel, `:3140`, base real ni `.env.local`. Sin migración ni dependencias nuevas. No se cambió el diseño (`app/globals.css` y `components/ui.tsx` sin diferencias contra `c01d6eb`).

Commit de código y pruebas: `9df53df`. El commit de documentación que lo sigue figura en el tablero.

## Qué se hizo

- **`/gestor/reportes`** (solo `coordinador_idc`; enlace «Reportes» en el menú después de «Clientes»). Filtros en la URL: periodo por fecha de alta (este mes, mes anterior, últimos 90 días, este año por defecto, rango), responsable y MT/BT.
- Cinco secciones: **Resumen**; **Expedientes por Gate** (en curso, hoy, con `GraficaBarras`); **Tiempo por Gate** (promedio y máximo en días hábiles de los Gates cerrados contra el plazo; en rojo y con «· Excede el plazo» si el promedio supera el plazo); **Retrasos** (expedientes con semáforo atrasado, del más atrasado al menos; «Requisito observado» si no hay días de atraso); **Total del trámite** (del alta al cierre del Gate 8, contra la meta de 22 días hábiles). Sin datos: «No hay expedientes en este periodo».
- **CSV**: `GET /api/gestor/reportes/csv?<filtros>`. 403 para cliente y admin, `no-store`, BOM UTF-8, CRLF, 11 columnas, prefijo `'` contra inyección de fórmulas y nombre `reporte-conecta-agil-AAAA-MM-DD.csv`. No incluye correos, teléfonos, RFC, documentos ni mensajes. Registra el evento de auditoría `reporte_exportado` solo con usuario y filtros (en demo no se audita).
- **PDF**: botón «Imprimir o guardar PDF» (`window.print()`) y `app/reportes-impresion.css` (solo `@media print`, importado únicamente por la página). Oculta barra, menú, chat, filtros y botones; imprime título, filtros y fecha y hora de Hermosillo; siempre en colores claros, incluso desde modo oscuro; las filas no se parten.
- **Demo**: la página y el CSV funcionan con 7 expedientes ficticios sin abrir SQLite.
- Criterios de cálculo: los tiempos cuentan días hábiles de forma inclusiva de `inicio_at` a `closed_at` (con los días inhábiles configurados); el total va de `created_at` al cierre del Gate 8; «Expedientes por Gate» cuenta solo los que siguen en curso.
- Los indicadores del admin (A13) no cambian.

## Pruebas

- Nueva `tests/e2e/supervisor-e2-reportes.mjs` (57 ✅; 58 con capturas), registrada en `isolated.mjs` (puerto 3228). Crea expedientes por la API del gestor, ajusta fechas y estados por SQL con un día inhábil, y compara contra cálculos hechos a mano: rol (403 para cliente y admin, sin sesión), números de cada sección, filtros y su URL, CSV (BOM, CRLF, columnas, sin datos personales, `'` en fórmulas, auditoría), impresión (oculta lo que debe y colores claros en oscuro), oscuro, 390 × 844 sin scroll horizontal, y que `globals.css`/`ui.tsx` no cambien.
- `supervisor-d1-demo.mjs` suma 2 comprobaciones (24 → 26 ✅): reportes y CSV en demo sin SQLite.
- `supervisor-e1e8-listas.mjs`: la revisión de `AppShell` ahora admite también el enlace «Reportes» (hasta 5 líneas agregadas).

## Verificación

Lint, `tsc`, `plantillas:check`, build local y build demo en exit 0. Regresión completa en copia aislada sin `.env.local` (`npm run test:e2e:isolated`, con build local previo):

**1,510 ✅ / 0 ❌ en 45 suites con conteo.** E2 57, demo 26, E1E8 65, M1 63, S1S2 47, E7 29, D1c 25, B3 20, migración 017 10, chat 61.

Logs en la carpeta de sesión `files\e2\`. Antes de la corrida verde, la suite E2 falló en su propia escritura (un estado inválido en el fixture, mayúsculas del CSS en una expresión, el color computado en `lab()` y selectores de tabla); fueron errores de la prueba, no del código.

## Capturas

65 (Reportes con datos ficticios) y 66 (vista de impresión emulada) en `docs/reporte/capturas/`.

## Pendiente

Revisión del supervisor. El PDF depende del diálogo de impresión del navegador (no se genera en el servidor).
