# Paso S1 + S2 — Contacto, horario y aviso de respuesta

## Estado

Implementado en la rama `paso-s1s2-contacto`, desde `paso-e7-errores` (`ab62731`), en una copia aislada. **No está aprobado** (pendiente de revisión del supervisor). No hubo push, merge, Vercel, `:3140`, base real ni `.env.local`. Sin migración.

Commits: `7fe487f` (código y pruebas) y el commit de documentación que lo sigue (hash final en el tablero).

**Se entrega apagado:** `content/contacto-idc.json` está vacío porque IDC aún no entrega teléfono, WhatsApp, correo, horario ni tiempo de respuesta. No se inventó ningún dato. Con el archivo vacío no aparece nada nuevo en pantalla.

## Qué se hizo

- `lib/contacto.ts`: validación del archivo (los datos inválidos se tratan como vacíos y se avisa en el log del servidor), enlaces `tel:` y `wa.me`, y cálculo de horario (`estaEnHorario`, `siguienteApertura`, `textoHorario`) en hora de Hermosillo (UTC-7, sin horario de verano) respetando los días inhábiles configurados.
- `app/api/contacto/route.ts`: GET público con `Cache-Control: public, max-age=60`. En local añade los días inhábiles del admin cuando hay horario. `E2E_CONTACTO_FICTICIO=1` (solo pruebas) devuelve datos ficticios.
- `components/PieContacto.tsx`: pie «Contacto IDC» en `AppShell` (todos los perfiles) y en el footer de `AuthShell` (login, registro, recuperación), más «Contacto» en el menú de Ayuda debajo de «Escríbenos». Sin datos no renderiza nada.
- `components/AvisoRespuestaIdc.tsx`: solo para el cliente, dentro del chat flotante y de `/portal/mensajes`: «Te respondemos en menos de N horas hábiles» y, fuera de horario, «Estamos fuera de horario. Te responderemos {mañana / el lunes / …} a las 9:00. Tu mensaje se guarda y le llega a tu Gestor IDC.» Nunca bloquea el envío. El gestor no lo ve.
- Modo demo: los campos llegan vacíos y no se consultan días inhábiles.

## Datos que necesita la dueña

Llenar `content/contacto-idc.json` (ejemplo con datos **ficticios**):

```json
{
  "telefono": "662 000 0000",
  "whatsapp": "662 000 0001",
  "correo": "contacto@ejemplo.invalid",
  "direccion": "",
  "horario": [{ "dias": [1, 2, 3, 4, 5], "desde": "09:00", "hasta": "18:00" }],
  "respuestaHorasHabiles": 4
}
```

- `dias`: 1 = lunes … 7 = domingo. Horas en `HH:MM`, `desde` anterior a `hasta`.
- **Suposición a confirmar:** si el número no empieza con `+` y tiene 10 dígitos, los enlaces `tel:` y `wa.me` anteponen +52 (México).
- Los días inhábiles son los que el admin ya configura en «Días inhábiles».

## Pruebas

- Nueva `tests/e2e/supervisor-s1s2-contacto.mjs` (47 ✅; 48 con capturas), registrada en `isolated.mjs` (puertos 3225 y 3226).
- `supervisor-d1-demo.mjs` suma `/api/contacto` en demo (20 → 21 ✅).
- `supervisor-m1-tema.mjs` (62 → 63 ✅): `AuthShell` ya no es archivo protegido; se exige que su diff contra `76e34ed` solo añada líneas con `PieContacto`. El diff permitido de `AppShell` incluye ahora la línea de `<main>`.
- `supervisor-e7-errores.mjs`: el diff de diseño se compara contra `9de91c3` porque S1/S2 modifica legítimamente `AppShell` y `AuthShell`.

## Verificación

Lint, `tsc`, `plantillas:check`, build local y build demo en exit 0. Regresión completa en copia aislada sin `.env.local` (`npm run test:e2e:isolated`):

**1,383 ✅ / 0 ❌ en 43 suites con conteo.** S1S2 47, E7 29, M1 63, D1c 25, demo 21, B3 20, migración 017 10, chat 61.

## Capturas

59 (portal con pie de contacto) y 60 (chat fuera de horario) en `docs/reporte/capturas/`, con **datos ficticios**.

## Pendiente

Datos reales de IDC (teléfono, WhatsApp, correo, horario y tiempo de respuesta) y revisión del supervisor.
