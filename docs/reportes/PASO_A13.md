# A13 · Indicadores visuales y títulos legibles

Rama `paso-a13`, basada en `desarrollo` `b42f39e`. Este reporte acompaña al commit de la parte A; no implica integración ni despliegue. Sin migración nueva: schema 14.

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

Pendiente: no implementada ni iniciada. Incluye indicadores locales y gráfica mensual desplazable.

## Parte C · Administrador

Pendiente: no implementada ni iniciada. Incluye tarjetas y gráficas basadas exclusivamente en metadatos.

## Verificación

- En copia aislada con `npm ci`: lint, TypeScript, `plantillas:check`, build local y regresión completa en verde. Sumando únicamente las líneas de suites con conteo: **1,054 ✅ / 0 ❌**. A13: **10 ✅ / 0 ❌**; A7: 39 ✅; A4: 127 ✅; simulador Zoho: 57 ✅; A8 admin: 26 ✅.
- Las suites que no producen conteo terminaron con exit 0. Las semillas se ejecutaron exclusivamente en bases temporales; Zoho y Resend se simularon.
- `npm run capturas` regeneró 23 imágenes base y 2 de A10b: 257 ✅ / 0 ❌ y A10b 15 ✅ / 0 ❌. La suite A11 regeneró sus imágenes con datos ficticios. La captura 03 muestra el logo grande y la indicación legible; la 19 muestra fechas de registro en Hermosillo.
- Tras la primera regresión, la captura falló porque la suite demo dejó ese build en modo demo. Se reconstruyó en local y se repitieron la regresión completa y las capturas con éxito.
- `npm ci` informó siete vulnerabilidades moderadas previamente conocidas; no se modificaron dependencias.
- Se detuvo solo el proceso verificado de :3140, se compiló en OneDrive y `db:migrate` confirmó schema 14, sin semillas. `npm run start:local` responde HTTP 200, modo local, schema 14; 4 usuarios, 59 eventos de auditoría y 2 filas de outbox. No se activó la sincronización de Gestores.
- No se inspeccionó el contenido de `.env.local`; no hubo push, merge ni despliegue. Las partes B y C quedan pendientes de la pausa y revisión solicitadas.
