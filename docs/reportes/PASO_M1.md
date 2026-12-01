# Paso M1 — Modo oscuro

## Estado

Implementado en la rama `paso-m1-modo-oscuro`, desde `desarrollo` (`76e34ed`), en una copia aislada. M1 **no está aprobado** (pendiente de revisión del supervisor). No hubo push, merge, Vercel, `:3140`, base real ni `.env.local`.

Commits: `4e48781` (código y pruebas) y el commit de documentación que lo sigue (ver el hash final en el tablero).

## Qué se hizo

- Botón luna/sol en la barra superior de todos los perfiles (cliente, gestor, admin y `gestor_tramites_cfe`), antes de las iniciales: tras la ayuda en cliente y gestor, tras la campana en admin y CFE. 36 × 36 px, `aria-label` «Cambiar a modo oscuro/claro» y `aria-pressed`.
- El modo claro es el predeterminado, incluso con el sistema operativo en oscuro. Lo oscuro solo aparece si se pulsa la luna. Se guarda en `localStorage` (`conecta-tema`); si el almacenamiento falla, la app sigue en claro sin errores.
- Un script mínimo en `<head>` pone `data-tema="oscuro"` antes de pintar para evitar el destello.
- Los colores viven en `app/tema-oscuro.css`, que solo actúa bajo `html[data-tema="oscuro"]` en páginas con el botón. Login, registro y privacidad no se tocan (conservan `conecta-prefs`).
- Archivos: `lib/tema.ts` (nuevo), `app/tema-oscuro.css` (nuevo), `app/layout.tsx`, `components/AppShell.tsx` (solo import, hook y botón; ningún `className` existente cambió), pruebas.
- No se modificaron `globals.css`, `AuthShell.tsx`, `ui.tsx`, `prefs.tsx` ni las páginas de login, registro y privacidad (verificado con la prueba contra `76e34ed`).

## Colores del modo oscuro

| Elemento | Claro | Oscuro |
|---|---|---|
| Barra superior | `#0d1f33` | `#070f1a` |
| Menú lateral | `#1b3d66` | `#0f2238` |
| Página | `#dbe8f5` | `#0e1826` |
| Cabecera de Panel | `#5885b1` | `#2b4a6f` |
| Cuerpo de Panel | `#b6cde3` | `#16263a` |
| Tarjeta / blanco | `#ffffff` | `#1d3047` |
| Líneas | grises / `#8fb0d1` | `#2e4762` |
| Texto / secundario | `#0d1f33` / `#3d5670` | `#e3ecf5` / `#9fb3c8` |
| Metas k1–k4 | `#7c4dff` `#2563eb` `#10b981` `#f59e0b` | `#a78bfa` `#6ea8ff` `#34d399` `#fbbf24` |

Ajustes por contraste (WCAG 4.5:1) respecto de la maqueta:

- Botón «Validar» (`emerald-600`) pasa a `#047857` (con blanco daba 3.65:1).
- Botón «Observar» (`amber-500`) pasa a `#fbbf24` con texto `#0d1f33` (daba 2.13:1).
- Chat flotante: ventana `#16263a`, cabecera `#2b4a6f`, filtro activo `#3a639a`, borde `#2e4762`.

Se quedan en blanco por diseño: el QR de OneAuth y los códigos de respaldo.

## Cambios a pruebas existentes

- `supervisor-d1c-barra.mjs` y `supervisor-d1-demo.mjs`: antes exigían «sin tema ni idioma» y 4/2/2 botones; ahora exigen **exactamente un botón de tema y ninguno de idioma** y 5/3/3 botones (cliente y gestor / admin / CFE). El demo suma dos comprobaciones de alternar tema sin tocar SQLite (la sonda sigue intacta).
- Nueva `supervisor-m1-tema.mjs` (55 ✅), registrada en `isolated.mjs`.

## Verificación

Regresión completa en copia aislada sin `.env.local`, con lint, `tsc`, `plantillas:check`, build local y build demo en exit 0:

**1,297 ✅ / 0 ❌ en 41 suites con conteo** (1,240 anteriores + 55 de M1 + 2 de demo). M1 55 ✅, D1c 25 ✅, demo 19 ✅, B3 20 ✅, migración 017 10 ✅, chat 61 ✅.

M1 verifica: modo claro con los mismos colores (con y sin sistema en oscuro); un botón por perfil y ningún botón de idioma; cambio sin recargar, persistencia y `data-tema` antes de hidratar; almacenamiento bloqueado; login sin cambios; sin fondos blancos y contraste suficiente en todas las pantallas del paso, menús desplegables y chat; QR en blanco; sin scroll horizontal a 390 px.

## Capturas

53–56 en `docs/reporte/capturas/` (datos ficticios) y comparación claro/oscuro en `docs/reportes/img/m1-claro-53…56`. No se retomó ninguna captura existente.

## Pendiente

- EN/ES (inglés) **no se replicó**: es el paso I1, después del 2 de diciembre.
- Revisión del supervisor. M1 entra a la presentación solo si queda aprobado el martes 1 dic a las 22:00.
