# A13 · Indicadores visuales y títulos legibles

Rama `paso-a13`. A13a fue aprobada e integrada en `desarrollo` y Vercel como `c49ee0a`; A13b está pendiente de revisión y no implica integración ni despliegue. Sin migración nueva: schema 14.

## Parte A · Títulos, fechas y metas del cliente

| Pantalla | Texto o elemento | Antes | Después |
|---|---|---|---|
| Portal del cliente | Metas del programa | Título sin color explícito; tarjetas simples solo en demo | Título azul marino reutilizable y tarjetas compartidas en local y demo |
| Cliente, Gestor IDC y administrador | Textos fuera de paneles sobre el fondo claro | Podían heredar blanco en modo oscuro | Texto azul marino del menú lateral sobre el fondo claro en ambos modos |
| Acceso, registro y recuperación | Enlace al aviso de privacidad | Contraste inadecuado al invertir el fondo | Color adaptado al fondo claro u oscuro |
| Registro | Indicación de contraseña local | Gris poco legible sobre el degradado | Blanco sobre fondo azul marino |
| Acceso, registro y recuperación | Errores y confirmaciones | Texto sobre el degradado o colores heredados en fondo claro | Mensajes con fondo y color explícitos |

El fondo de los perfiles permanece claro en ambos temas, por lo que `#0d1f33` conserva el contraste en ambos. Las tres metas del portal comparten su fuente y `MetaCard` con el gestor. En local se aclara que son metas del reto, no resultados del expediente, incluso si el cliente no tiene expediente.

Los timestamps se presentan en `America/Hermosillo`; una fecha pura `YYYY-MM-DD` conserva su día. Los vencimientos almacenados a medianoche UTC representan fechas calendario y se conservan como tales. También se fija Hermosillo para el reloj de cabecera y la hora en Integraciones.

## Parte B · Gestor

Las cuatro metas compartidas se muestran también en local, separadas de los indicadores reales. Los tiempos, rechazos y semáforo actual usan tarjetas con contorno; los ocho Gates muestran barras horizontales y cantidades.

La gráfica mensual cuenta registros por `expedientes.created_at`, expedientes con Gate 8 (`G7` interno) actualmente cerrado por `gates.closed_at` y eventos `cfe_incompleto` por `event_date`. Cada evento CFE cuenta una vez, incluso si un expediente tiene varios reportes. Los timestamps se agrupan en Hermosillo y las fechas puras conservan el día. Se generan los meses desde enero del primer año con datos hasta diciembre del año actual; sin datos se empieza en 2026. Los datos futuros posteriores al año actual no se muestran.

El selector desplaza a enero del año y muestra sus tres totales; al abrir se sitúa en el mes actual. El desplazamiento admite gestos táctiles y, con varios años, un control visible sincronizado con el área desplazable. Cada barra muestra sus cantidades con iniciales, además de leyenda, etiquetas accesibles y tabla equivalente, sin depender solo del color. El componente de barras también muestra la gráfica semanal ilustrativa de demo y podrá reutilizarse en C. No se inventa historial del semáforo: solo se conoce su estado actual. Si un Gate se reabre, la base no conserva una historia completa de cierres; la gráfica cuenta su cierre actual, no cierres anteriores.

## Parte C · Administrador

Pendiente: no implementada ni iniciada. Incluye tarjetas y gráficas basadas exclusivamente en metadatos.

## Verificación

- En copia aislada con `npm ci`: lint, TypeScript, `plantillas:check`, build local y regresión completa en verde. Sumando únicamente las líneas de suites con conteo: **1,054 ✅ / 0 ❌**. A13: **10 ✅ / 0 ❌**; A7: 39 ✅; A4: 127 ✅; simulador Zoho: 57 ✅; A8 admin: 26 ✅.
- Las suites que no producen conteo terminaron con exit 0. Las semillas se ejecutaron exclusivamente en bases temporales; Zoho y Resend se simularon.
- `npm run capturas` regeneró 23 imágenes base y 2 de A10b: 257 ✅ / 0 ❌ y A10b 15 ✅ / 0 ❌. La suite A11 regeneró sus imágenes con datos ficticios. La captura 03 muestra el logo grande y la indicación legible; la 19 muestra fechas de registro en Hermosillo.
- Tras la primera regresión, la captura falló porque la suite demo dejó ese build en modo demo. Se reconstruyó en local y se repitieron la regresión completa y las capturas con éxito.
- `npm ci` informó siete vulnerabilidades moderadas previamente conocidas; no se modificaron dependencias.
- Se detuvo solo el proceso verificado de :3140, se compiló en OneDrive y `db:migrate` confirmó schema 14, sin semillas. `npm run start:local` responde HTTP 200, modo local, schema 14; 4 usuarios, 59 eventos de auditoría y 2 filas de outbox. No se activó la sincronización de Gestores.
- No se inspeccionó el contenido de `.env.local`; no hubo push, merge ni despliegue durante A13a.

### Verificación de A13b

En un worktree aislado con `npm ci`: lint, TypeScript, `plantillas:check`, build local y regresión completa en verde. Sumando solo las líneas de suites con conteo: **1,066 ✅ / 0 ❌**; A13: **21 ✅ / 0 ❌**. `regresiones-pr1`, `migration-004-with-data`, `db-migrate` y `db-seed` terminaron con exit 0 sin conteo.

| Suite | ✅ | ❌ |
|---|---:|---:|
| migration-010-with-data | 4 | 0 |
| migration-011-with-data | 3 | 0 |
| migration-012-with-data | 3 | 0 |
| migration-014-with-data | 4 | 0 |
| supervisor-a0-runner | 8 | 0 |
| supervisor-pasos-1-4 | 94 | 0 |
| supervisor-documentos | 36 | 0 |
| supervisor-paso6 | 13 | 0 |
| supervisor-gestores | 27 | 0 |
| supervisor-flujo-g0-g2 | 37 | 0 |
| supervisor-a1-firma-ui | 18 | 0 |
| supervisor-a3 | 13 | 0 |
| supervisor-paso7 | 6 | 0 |
| supervisor-flujo-g3-g7 | 68 | 0 |
| corrida-ui-g0-g7 | 228 | 0 |
| supervisor-seguridad-aislado | 10 | 0 |
| supervisor-seguridad-ataque | 38 | 0 |
| supervisor-origen-8d | 36 | 0 |
| supervisor-a4 | 127 | 0 |
| supervisor-zoho-api | 57 | 0 |
| supervisor-mfa-rotacion | 10 | 0 |
| supervisor-a9-aviso | 16 | 0 |
| supervisor-a8-admin | 26 | 0 |
| supervisor-a8b-recuperacion | 19 | 0 |
| supervisor-a6-cuentas | 26 | 0 |
| supervisor-a10b-cuentas | 15 | 0 |
| supervisor-a10-integraciones | 31 | 0 |
| supervisor-a13-indicadores | 21 | 0 |
| supervisor-a7-admin | 40 | 0 |
| supervisor-a5-demo | 10 | 0 |
| supervisor-a5-zoho | 5 | 0 |
| supervisor-a11-zoho-usuarios | 17 | 0 |

`npm run capturas` produjo 23 imágenes base, 2 de A10b y la nueva 36 con datos ficticios. La generación base dio 257 ✅ / 0 ❌; A10b 15 ✅ / 0 ❌; A13 21 ✅ / 0 ❌. Se actualizaron las capturas 09 y 36. Las semillas y todas las pruebas utilizaron bases temporales y transportes de Zoho y Resend simulados. `npm ci` informó siete vulnerabilidades moderadas ya conocidas; no se cambiaron dependencias.

Se detuvo solo el proceso verificado de :3140, se compiló en OneDrive y `db:migrate` confirmó schema 14, sin semilla. `npm run start:local` responde HTTP 200, modo local, schema 14, con 4 usuarios y 2 filas de outbox. Health muestra 84 eventos de auditoría, frente a los 59 de la comprobación anterior del supervisor; no se investigó la causa. No se leyó el contenido de `.env.local`, ni hubo push, merge, despliegue o activación de la sincronización. La parte C no se inició.
