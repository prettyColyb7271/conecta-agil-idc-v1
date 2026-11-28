# 10. Resumen de pruebas

## Regresión aislada del código integrado

Validación nueva sobre una copia aislada de `paso-docs`, basada en `20c57f7`; el código de aplicación corresponde a `desarrollo` en `45253f9`. Se ejecutaron `npm ci`, lint, TypeScript, revisión de plantillas, build local y la regresión completa. La copia no contiene `.env.local`.

La regresión levanta la aplicación en una instancia y puerto de prueba, crea un `LOCAL_DATA_DIR` temporal y lo elimina al finalizar. Fuerza `EMAIL_TRANSPORT=file` y `ZOHO_TRANSPORT=file`, con credenciales externas vacías. Ninguna suite envía correo real ni llama a Zoho real; la suite de transporte API de Zoho usa un simulador HTTP local.

| Comprobación | Resultado |
|---|---:|
| `npm run lint` | ✅ |
| `npx tsc --noEmit` | ✅ |
| `npm run plantillas:check` | ✅ 5 plantillas DOCX y F-01 PDF |
| `npm run build` en modo local | ✅ |
| `npm run test:e2e:isolated` | ✅ 27 suites con conteo: **969 ✅ / 0 ❌** |
| `npm run capturas` | ✅ 255 ✅ / 0 ❌; 23 capturas verificadas |

## Desglose de suites con conteo

| Suite | ✅ | ❌ |
|---|---:|---:|
| `migration-010-with-data` | 4 | 0 |
| `migration-011-with-data` | 3 | 0 |
| `migration-012-with-data` | 3 | 0 |
| `supervisor-a0-runner` | 8 | 0 |
| `supervisor-pasos-1-4` | 94 | 0 |
| `supervisor-documentos` | 33 | 0 |
| `supervisor-paso6` | 13 | 0 |
| `supervisor-gestores` | 27 | 0 |
| `supervisor-flujo-g0-g2` | 37 | 0 |
| `supervisor-a1-firma-ui` | 18 | 0 |
| `supervisor-a3` | 13 | 0 |
| `supervisor-paso7` | 6 | 0 |
| `supervisor-flujo-g3-g7` | 68 | 0 |
| `corrida-ui-g0-g7` | 228 | 0 |
| `supervisor-seguridad-aislado` | 10 | 0 |
| `supervisor-seguridad-ataque` | 38 | 0 |
| `supervisor-origen-8d` | 36 | 0 |
| `supervisor-a4` | 126 | 0 |
| `supervisor-zoho-api` | 54 | 0 |
| `supervisor-mfa-rotacion` | 10 | 0 |
| `supervisor-a9-aviso` | 16 | 0 |
| `supervisor-a8-admin` | 26 | 0 |
| `supervisor-a8b-recuperacion` | 19 | 0 |
| `supervisor-a6-cuentas` | 26 | 0 |
| `supervisor-a7-admin` | 38 | 0 |
| `supervisor-a5-demo` | 10 | 0 |
| `supervisor-a5-zoho` | 5 | 0 |
| **Total de suites con conteo** | **969** | **0** |

`regresiones-pr1`, `migration-004-with-data`, `db-migrate` y `db-seed` también terminaron con exit 0, pero no imprimen contador propio. La regresión incluye la recuperación de Cliente del paso 8d (`supervisor-seguridad-ataque` y `supervisor-origen-8d`), así como las pruebas A8b de recuperación por código.

`regresiones-pr1` cubre fechas de calendario, niveles de alerta y traducción de Gates. También verifica los estados “Cargando…” y “No se pudo cargar el avance”; “Reintentar” forma parte de la interfaz de revisión.

## Capturas

`npm run capturas` recorrió escenarios ficticios y verificó 23 imágenes, incluidos los menús actuales “Auditoría” y “Mi seguridad”. La revisión visual confirmó que las capturas actuales no contienen QR, secretos ni enlaces de contraseña. La captura A8b de recuperación fue copiada al reporte con el valor del código oculto, por ser una credencial temporal generada durante la prueba.

## Interpretación

Estas pruebas verifican reglas y flujos con datos ficticios; no miden el desempeño de un piloto ni demuestran el cumplimiento de metas de operación. La consulta de expediente sí se registra en auditoría sin guardar contenido, lo cual permite medir la meta de consulta menor a cinco minutos durante un ensayo real.
