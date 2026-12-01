# Paso M1 — Modo oscuro

## Estado

Implementado en la rama `paso-m1-modo-oscuro`, desde `desarrollo` (`76e34ed`), en una copia aislada. M1 fue **aprobado por el supervisor** en `c01d6eb`. No hubo push, merge, Vercel, `:3140`, base real ni `.env.local`.

Commits: `4e48781` (código y pruebas) y el commit de documentación que lo sigue (ver el hash final en el tablero).

## Qué se hizo

- Botón luna/sol en la barra superior de todos los perfiles (cliente, gestor, admin y `gestor_tramites_cfe`), antes de las iniciales: tras la ayuda en cliente y gestor, tras la campana en admin y CFE. 36 × 36 px, `aria-label` «Cambiar a modo oscuro/claro» y `aria-pressed`.
- El modo claro es el predeterminado, incluso con el sistema operativo en oscuro. Lo oscuro solo aparece si se pulsa la luna. Se guarda en `localStorage` (`conecta-tema`); si el almacenamiento falla, la app sigue en claro sin errores.
- Un script mínimo en `<head>` pone `data-tema="oscuro"` antes de pintar para evitar el destello.
- Los colores viven en `app/tema-oscuro.css`, que solo actúa bajo `html[data-tema="oscuro"]` en páginas con el botón. Login, registro y privacidad no se tocan (conservan `conecta-prefs`).
- Archivos: `lib/tema.ts` (nuevo), `app/tema-oscuro.css` (nuevo), `app/layout.tsx`, `components/AppShell.tsx` (import, hook, botón y, tras el ajuste del supervisor, la fecha corta y los ajustes móviles descritos abajo), pruebas.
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

- `supervisor-d1c-barra.mjs` y `supervisor-d1-demo.mjs`: en la validación original de M1 exigían exactamente un botón de tema y ninguno de idioma. Tras el paso I1, se actualizaron para exigir también exactamente un selector EN/ES; ahora comprueban 6/4/4 botones (cliente y gestor / admin / CFE). El demo confirma que el selector no provoca consultas a SQLite.
- Nueva `supervisor-m1-tema.mjs` (55 ✅), registrada en `isolated.mjs`.

## Verificación

Regresión completa en copia aislada sin `.env.local`, con lint, `tsc`, `plantillas:check`, build local y build demo en exit 0:

**1,297 ✅ / 0 ❌ en 41 suites con conteo** (1,240 anteriores + 55 de M1 + 2 de demo). M1 55 ✅, D1c 25 ✅, demo 19 ✅, B3 20 ✅, migración 017 10 ✅, chat 61 ✅.

M1 verifica: modo claro con los mismos colores (con y sin sistema en oscuro); un botón de tema por perfil y, tras I1, exactamente un selector EN/ES; cambio sin recargar, persistencia y `data-tema` antes de hidratar; almacenamiento bloqueado; login sin cambios; sin fondos blancos y contraste suficiente en todas las pantallas del paso, menús desplegables y chat; QR en blanco; sin scroll horizontal a 390 px.

## Capturas

53–56 en `docs/reporte/capturas/` (datos ficticios) y comparación claro/oscuro en `docs/reportes/img/m1-claro-53…56`. No se retomó ninguna captura existente.

## Ajuste del supervisor (fecha en celular y selectores del chat)

Revisión sobre `0fa9b6f` (regresión del supervisor 1,297 ✅ / 0 ❌).

1. **Fecha de la barra a < 640 px (claro y oscuro).** Con cinco iconos la fecha se partía. Ahora, solo por debajo de 640 px, se muestra la fecha corta en dos renglones sin partir palabras («30/11/2026» / «8:24 p.m.») y la fecha larga actual lleva `hidden sm:block`. **Desviación del ejemplo del supervisor:** se omitió el día de la semana («Lun») porque con él la fecha no cabía en 390 px con cinco iconos. Para que cupiera, solo en < 640 px: logo `h-7` (en ≥ 640 px sigue `h-8`), margen del logo `px-1` (en ≥ 640 px sigue `px-2`), separación `gap-1.5` (en ≥ 640 px sigue `gap-3`) y la línea divisoria vertical oculta (en ≥ 640 px se muestra). En ≥ 640 px las clases efectivas son las mismas de antes.
2. **Selectores del chat.** Las reglas de `app/tema-oscuro.css` del chat flotante ahora exigen `[data-chat-flotante]` (atributo agregado al botón y a la ventana en `ChatFlotante.tsx`), por lo que ya no pueden afectar a otros módulos CSS.
3. **Pruebas.** `supervisor-m1-tema` añade, a 390 × 844 en claro y oscuro para cliente, gestor y admin: fecha en dos renglones, sin desbordar ni partir palabras, hora visible y sin scroll horizontal; y a 1366 px la fecha larga se conserva. La comprobación de `AppShell` contra `76e34ed` ahora admite solo esos ajustes móviles. Capturas 56 y `m1-claro-56` retomadas.

Verificación: lint, `tsc`, plantillas, build local y demo en exit 0; regresión completa en copia aislada sin `.env.local`: **1,304 ✅ / 0 ❌ en 41 suites** (M1 62, D1c 25, demo 19, B3 20, migración 017 10, chat 61).

## Seguimiento

- EN/ES no formó parte del alcance de M1; quedó implementado posteriormente en I1, cuya revisión del supervisor sigue pendiente.
- La fecha móvil y los selectores EN/ES se verifican en la regresión actual de I1.
