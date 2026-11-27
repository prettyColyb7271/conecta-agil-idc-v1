# 10. Resumen de pruebas

## Última regresión documentada para esta base

La evidencia disponible para `desarrollo` (`d29d462`, A1) está en [`docs/reportes/PASO_A1.md`](../reportes/PASO_A1.md). El reporte registra 386 comprobaciones aprobadas y 0 fallidas. El conjunto ejecutó 16 comandos/suites: 12 suites con conteo de aserciones y cuatro comandos auxiliares que terminaron correctamente sin publicar conteo. No se atribuyen aquí los 612 resultados de la rama A2, porque no forma parte del commit base elegido para estos documentos.

| Suite | Cobertura resumida | Resultado documentado |
|---|---|---:|
| `supervisor-a0-runner` | Regresión de etapas iniciales y controles del supervisor. | 8 ✅ / 0 ❌ |
| `supervisor-pasos-1-4` | Alta y flujo de etapas iniciales. | 94 ✅ / 0 ❌ |
| `supervisor-documentos` | Requisitos, documentos, cargas y revisión. | 33 ✅ / 0 ❌ |
| `supervisor-paso6` | Flujo correspondiente al paso 6. | 13 ✅ / 0 ❌ |
| `supervisor-gestores` | Acciones y permisos del perfil Gestor IDC. | 27 ✅ / 0 ❌ |
| `supervisor-flujo-g0-g2` | Gates iniciales y reglas del flujo de firma. | 37 ✅ / 0 ❌ |
| `supervisor-a1-firma-ui` | Firma G2 con las rutas de interfaz, dos gestores y cuatro ojos. | 18 ✅ / 0 ❌ |
| `supervisor-paso7` | Evidencias externas del paso 7. | 6 ✅ / 0 ❌ |
| `supervisor-flujo-g3-g7` | Reglas de cierre y evidencia de G3–G7 en API. No demuestra que exista la UI A2 en `desarrollo`. | 68 ✅ / 0 ❌ |
| `supervisor-seguridad-aislado` | Controles de seguridad en datos aislados. | 10 ✅ / 0 ❌ |
| `supervisor-seguridad-ataque` | Casos adversariales de autenticación y permisos. | 36 ✅ / 0 ❌ |
| `supervisor-origen-8d` | Validación de origen y accesos de red permitidos. | 36 ✅ / 0 ❌ |
| **Total** | **12 suites con aserciones** | **386 ✅ / 0 ❌** |

Comandos auxiliares sin conteo de aserciones, también anotados como exitosos en `PASO_A1.md`: `regresiones-pr1`, `migration-004-with-data`, `db-migrate` (base temporal) y `db-seed` (base temporal).

La regresión aislada fue reportada con `npm run test:e2e:isolated`; el mismo reporte indica que lint, TypeScript, revisión de plantillas y build aislado también pasaron. Estos son resultados históricos reportados, no ejecuciones nuevas realizadas para redactar esta documentación.

## Cobertura pendiente para el reporte final

- ★ **A2:** flujo e2e completo desde la interfaz G0–G7 y casos de reproceso selectivo D10; el informe A2 indica resultados más recientes, pero pertenecen a la rama `paso-a2`, no a la base `desarrollo` seleccionada aquí.
- ★ **A3:** alertas/indicadores visibles y sus pruebas.
- ★ **A5:** corrida reproducible desde datos ficticios limpios, guion y capturas.
- Los resultados de ensayo cronometrado, piloto con usuarios y metas de negocio no se deducen de estas pruebas automatizadas.
