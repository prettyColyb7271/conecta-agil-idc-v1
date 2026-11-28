# 5.3 Cambios de alcance y trabajo pendiente

La base de esta comparación es el código integrado en `desarrollo` en `45253f9`. Los resultados de operación se clasifican como hechos solo cuando existe evidencia del código o de una prueba; las metas no se presentan como resultados medidos.

## Qué se construyó frente al anteproyecto

| Objetivo | Estado | Evidencia y límite |
|---|---|---|
| **Objetivo general.** Diseñar, desarrollar y validar Conecta Ágil para centralizar y dar seguimiento a trámites IDC ante CFE, con una meta de reducir de 9 a un máximo de 4.5 semanas desde el fin de obra hasta la energización; el anteproyecto también planteó sincronización con Zoho CRM y Zoho Projects. | **Parcial** | La plataforma contiene expediente digital, requisitos, formatos, Gates, responsables e indicadores. Solo se desarrolló el trámite FV en MT; Projects recibe metadatos, CRM no está configurado y no se ha medido una reducción real en un piloto. |
| **2.1 Específico.** Estandarizar los tres trámites prioritarios con listas, responsables, expediente digital, formularios, seguimiento, captura única y reutilización de datos. | **Parcial** | Se implementó interconexión FV en MT, no los tres trámites. La captura, requisitos y reutilización de formatos están en `/portal`, `/gestor` y `/portal/formatos`; el alcance se acotó en las decisiones D7 y D9. |
| **2.2 Medible.** Medir energización de 9 a menos de 4.5 semanas; aceptación al primer ingreso de 50% a más de 90%; consulta de estatus de 1 día a menos de 5 minutos; gestión semanal de 12 a 6 horas o menos. | **Parcial** | El Gestor calcula datos locales y la auditoría registra aperturas de detalle sin contenido. Las pruebas e2e verifican el cálculo y el registro, pero no hay una corrida con usuarios reales que demuestre estas metas. |
| **2.3 Alcanzable.** Entregar una primera versión funcional con herramientas disponibles y el personal actual de IDC, con controles de campos, vigencias, documentos y reglas. | **Hecho para la primera versión** | La aplicación local, SQLite, plantillas y flujos G0–G7 pasan la regresión aislada. El piloto con personas y expedientes reales sigue pendiente; las pruebas usan datos ficticios. |
| **2.4 Realista.** Enfocar la mejora en calidad del expediente, seguimiento, vigencias y visibilidad, sin sustituir a CFE ni a UVIE; el anteproyecto atribuye 68% de los días de retraso identificados a tiempos muertos internos. | **Hecho en el alcance del producto** | La plataforma valida requisitos, asigna responsables, registra eventos y muestra avance. No sustituye portales ni decisiones de CFE/UVIE y no garantiza tiempos de terceros; el impacto operativo aún no se ha medido. |
| **2.5 A tiempo.** Diseñar, probar y validar la primera versión en siete semanas, con diagnóstico, diseño, construcción, integraciones, piloto y medición. | **Parcial** | La versión funcional y las pruebas están documentadas. La comparación completa del cronograma planeado contra el real y el ensayo cronometrado deben cerrarse en el reporte final. |

## Decisiones desde A4

| Tema | Alcance actual | Evidencia |
|---|---|---|
| Zoho Projects | Integración de una vía por outbox; transporte `file` o `api`; una cola por expediente y actualizaciones de tareas. Solo metadatos. Los documentos no salen de la plataforma. | [`ARQUITECTURA.md`](ARQUITECTURA.md), [`PASO_A4.md`](../reportes/PASO_A4.md), `lib/zoho/outbox.ts`. |
| Zoho CRM y Desk | No están configurados; no se sincronizan contactos de clientes. | `lib/zoho/`, [`PASO_A4.md`](../reportes/PASO_A4.md). |
| SMS / MFA | SMS no se incorporó. El acceso usa TOTP compatible con OneAuth y códigos de respaldo. | [`SEGURIDAD.md`](SEGURIDAD.md), [`PASO_A8b.md`](../reportes/PASO_A8b.md). |
| CAPTCHA externo | No se integró; evita enviar datos a un proveedor externo en esta fase. | [`PASO_A8b.md`](../reportes/PASO_A8b.md). |
| Incidentes | El panel detecta alertas y permite acciones de seguridad disponibles. El ciclo completo con responsable, notas y estados mitigado/cerrado queda como trabajo futuro. | `/admin/incidentes`, [`PASO_A8.md`](../reportes/PASO_A8.md). |
| Aviso de privacidad | Se publica la versión `0.1-borrador`; conserva marcadores por confirmar y requiere aprobación de IDC y revisión legal antes de atender clientes reales. | `/privacidad`, [`PASO_A9.md`](../reportes/PASO_A9.md). |
| Cuentas de presentación | Se preparan para ensayos con cuentas y datos ficticios. Los enlaces personales son de un solo uso y no se incluyen en el reporte. | [`PASO_A6.md`](../reportes/PASO_A6.md), `scripts/cuentas-demo.ts`. |
| Almacenamiento y nube | La aplicación usa almacenamiento local configurado; no ofrece administración/respaldos desde el panel ni migración a nube. Queda para una fase posterior. | [`ARQUITECTURA.md`](ARQUITECTURA.md), `LOCAL_DATA_DIR`. |

Las figuras 5a y 5b muestran el flujo actual de Gates y el reproceso CFE selectivo. El chat Cliente–Gestor, la gestión de almacenamiento/respaldos y la decisión del servidor de piloto (D1–D3) siguen pendientes. La plataforma no presenta los resultados esperados del anteproyecto como resultados alcanzados.
