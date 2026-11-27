# 10. Resumen de pruebas

## Regresión aislada de la base integrada

Ejecución nueva el **27/11/2026** en un worktree con `npm ci`, `APP_MODE=local`, `npm run build` y `npm run test:e2e:isolated`. El worktree de validación quedó en `bd21a68`, rama `docs-reporte` rebasada directamente sobre `desarrollo`; el código de aplicación comprobado es el de `3554d68` (no se modificó código entre ambos). Build y TypeScript terminaron correctamente. El runner ejecutó **18 comandos/suites**; **14** publicaron conteo: **626 ✅ / 0 ❌**. Los cuatro comandos restantes terminaron con exit 0 y no publican contador. Conteos tomados del resumen de esta corrida, no de reportes históricos.

| Comando / suite | Cobertura de esta ejecución | Resultado |
|---|---|---:|
| `regresiones-pr1` — [`tests/e2e/regresiones-pr1.ts`](../../tests/e2e/regresiones-pr1.ts) | Visibilidad de documentos cliente, semáforo, encabezado en carga/error, mapeo de Gate y traducción de errores, meses calendario, fechas y niveles/textos de alerta. | Exit 0; sin contador |
| `migration-004-with-data` — [`tests/e2e/migration-004-with-data.mjs`](../../tests/e2e/migration-004-with-data.mjs) | Aplica la migración 004 sobre una base que ya contiene datos y verifica que observaciones y referencias a documentos permanezcan. | Exit 0; sin contador |
| `supervisor-a0-runner` — [`tests/e2e/supervisor-a0-runner.mjs`](../../tests/e2e/supervisor-a0-runner.mjs) | Reporte de fallos, excepciones, continuación de suites y bloqueo de corridas concurrentes/obsoletas. | 8 ✅ / 0 ❌ |
| `db-migrate` — [`scripts/db-migrate.ts`](../../scripts/db-migrate.ts) | Aplica las migraciones a la base temporal de la regresión local. | Exit 0; sin contador |
| `db-seed` — [`scripts/db-seed.ts`](../../scripts/db-seed.ts) | Carga datos ficticios en la base temporal para los escenarios e2e. | Exit 0; sin contador |
| `supervisor-pasos-1-4` — [`tests/e2e/supervisor-pasos-1-4.mjs`](../../tests/e2e/supervisor-pasos-1-4.mjs) | Health y modo local, guardas de páginas/API y origen, registro/aprobación, alta y aislamiento de expedientes, asignación, captura, documentos, notificaciones y cuentas. | 94 ✅ / 0 ❌ |
| `supervisor-documentos` — [`tests/e2e/supervisor-documentos.mjs`](../../tests/e2e/supervisor-documentos.mjs) | Cargas PDF/imagen, MIME y tamaño, integridad/descarga, permisos entre expedientes, nombres, observaciones y privacidad de notas internas. | 33 ✅ / 0 ❌ |
| `supervisor-paso6` — [`tests/e2e/supervisor-paso6.mjs`](../../tests/e2e/supervisor-paso6.mjs) | Reglas de privacidad y cierre de G0/G1, acceso a Gates, permisos para generar formatos y validación de plantillas; denegación del rol admin. | 13 ✅ / 0 ❌ |
| `supervisor-gestores` — [`tests/e2e/supervisor-gestores.mjs`](../../tests/e2e/supervisor-gestores.mjs) | Alta/reset de Gestor, enlaces de contraseña de un solo uso, cambios y revocación de sesiones, auditoría y no exposición de secretos. | 27 ✅ / 0 ❌ |
| `supervisor-flujo-g0-g2` — [`tests/e2e/supervisor-flujo-g0-g2.mjs`](../../tests/e2e/supervisor-flujo-g0-g2.mjs) | Flujo G0–G2, requisitos y formatos, firma presencial, escaneos verificados por otro Gestor y generación/revisión de PDF/DOCX. | 37 ✅ / 0 ❌ |
| `supervisor-a1-firma-ui` — [`tests/e2e/supervisor-a1-firma-ui.mjs`](../../tests/e2e/supervisor-a1-firma-ui.mjs) | Firma A1: generación/impresión de F-01/F-02, carga de escaneos, regla de cuatro ojos, registro y cierre del Gate correspondiente. | 18 ✅ / 0 ❌ |
| `supervisor-a3` — [`tests/e2e/supervisor-a3.mjs`](../../tests/e2e/supervisor-a3.mjs) | Banner rojo de oficio a cinco días para Cliente y Gestor, fecha `dd/mm/aaaa`, ausencia de metas demo en portal local, indicadores reales, alertas de Gate y auditoría de aperturas sin contenido. | 12 ✅ / 0 ❌ |
| `supervisor-paso7` — [`tests/e2e/supervisor-paso7.mjs`](../../tests/e2e/supervisor-paso7.mjs) | Requisitos de evidencia externa y permisos para consultar/registrar eventos en G3–G7. | 6 ✅ / 0 ❌ |
| `supervisor-flujo-g3-g7` — [`tests/e2e/supervisor-flujo-g3-g7.mjs`](../../tests/e2e/supervisor-flujo-g3-g7.mjs) | Eventos externos y cierres G3–G7, acuse, oficio/subgate, requisitos UIIE, reproceso selectivo, feedback/notas, acuse nuevo y nueva firma si se observó R01. | 68 ✅ / 0 ❌ |
| `corrida-ui-g0-g7` — [`tests/e2e/corrida-ui-g0-g7.mjs`](../../tests/e2e/corrida-ui-g0-g7.mjs) | Recorrido e2e completo G0–G7; portal con los 11 documentos ordenados, notas internas ocultas, responsables/retroalimentación, reproceso, firma y acuse posteriores al reinicio. | 228 ✅ / 0 ❌ |
| `supervisor-seguridad-aislado` — [`tests/e2e/supervisor-seguridad-aislado.mjs`](../../tests/e2e/supervisor-seguridad-aislado.mjs), [`tests/e2e/supervisor-seguridad.mjs`](../../tests/e2e/supervisor-seguridad.mjs) | MFA y códigos de respaldo de un solo uso, solicitud de recuperación de cliente y acceso/exportación de bitácora en instancia temporal. | 10 ✅ / 0 ❌ |
| `supervisor-seguridad-ataque` — [`tests/e2e/supervisor-seguridad-ataque.mjs`](../../tests/e2e/supervisor-seguridad-ataque.mjs) | Casos adversariales de MFA, permisos y bitácora; recuperación 8d del cliente (respuesta genérica, enlace IDC de un solo uso, reutilización rechazada y acceso con nueva contraseña), secretos y tokens no expuestos. | 36 ✅ / 0 ❌ |
| `supervisor-origen-8d` — [`tests/e2e/supervisor-origen-8d.mjs`](../../tests/e2e/supervisor-origen-8d.mjs) | Orígenes permitidos/rechazados, host, protocolo, puerto y encabezados reenviados. | 36 ✅ / 0 ❌ |
| **Total de aserciones contadas** | **14 comandos/suites con conteo** | **626 ✅ / 0 ❌** |

La recuperación de cliente del paso 8d continúa cubierta por `supervisor-seguridad-ataque`; los controles de origen del mismo paso se verifican además en `supervisor-origen-8d`. En A1, `regresiones-pr1` comprueba los textos “Cargando…” y “No se pudo cargar el avance”; el botón “Reintentar” está en `components/LocalGestorReview.tsx`.

La corrida usa bases y cuentas ficticias, por lo que no demuestra tiempos de operación ni cumplimiento de la meta de consulta menor a cinco minutos. La auditoría de aperturas implementada para medirla se comprueba en `supervisor-a3.mjs`.

## Trabajo futuro

★ A4: Zoho Projects. ★ A5: kit reproducible, guion y capturas. ★ A6: cuentas y correo de presentación. ★ D1: chat cliente–Gestor IDC. ★ D2: gestión de almacenamiento. ★ D3: servidor del piloto. Estos puntos no forman parte del total de pruebas de esta base.
