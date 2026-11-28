# Paso Docs · actualización del material técnico

**Estado:** 🟡 Implementado; pendiente de revisión del supervisor.  
**Rama:** `paso-docs`.  
**Base de código:** `desarrollo` en `45253f9`; merge documental `20c57f7`.  
**Alcance:** documentación, diagramas y capturas. No se modificó código de la aplicación.

## Cambios realizados

- Actualizados `ARQUITECTURA.md`, `MAPA_PANTALLAS.md`, `SEGURIDAD.md`, `PRUEBAS_RESUMEN.md` y `CAMBIOS_DE_ALCANCE.md` a la base integrada A4–A6.
- Actualizadas las fuentes Mermaid y las Figuras 1, 3 y 8: outbox/correo; menú actual por perfil; login, MFA, recuperación por enlace o código y el límite de registro de la demo.
- Copiadas las 23 capturas actuales (01–22 y 22b). Añadidas las cuatro capturas A8 y las tres A8b como Imágenes 23–29. En la copia del reporte de la Imagen 27 se cubrió el valor del código temporal de prueba.
- Actualizado `00_LEEME_PRIMERO/INDICE_REPORTE_FINAL.md` con los títulos actuales y las Imágenes 27–29.
- Actualizada la fila 16 del tablero a 🟡.

## Hallazgos documentados

1. En `APP_MODE=demo`, el API de `/registro` responde 404. Vercel no crea cuentas persistentes y desde esa demo no se puede asignar un rol real a una cuenta registrada. Para eso se requiere una instancia local con base persistente.
2. El endpoint de registro permite una contraseña de 10 caracteres, mientras que definir/cambiar contraseña exige 12. Se dejó la diferencia explícita en `SEGURIDAD.md`; no se cambió la aplicación porque este paso es documental.
3. El aviso de privacidad continúa en `0.1-borrador`, pendiente de confirmación de IDC y revisión legal.
4. La captura histórica A8b de recuperación contenía un código generado para una base temporal. Se ocultó el valor en la copia de reporte; no se modificó el archivo fuente de A8b.
5. A10 y las fases posteriores no se implementaron ni describieron como funciones existentes; quedan fuera de esta base documental.

## Validación aislada

Se usó una copia temporal preparada con `npm ci`; no contenía `.env.local`. Lint, TypeScript, revisión de plantillas y build local terminaron correctamente. La regresión completa terminó con **27 suites con conteo: 969 ✅ / 0 ❌**. Cuatro procesos adicionales (`regresiones-pr1`, `migration-004-with-data`, `db-migrate` y `db-seed`) terminaron con exit 0 sin contador.

`npm run capturas` terminó con **255 ✅ / 0 ❌** y verificó 23 imágenes ficticias. La inspección visual confirmó que las capturas nuevas no muestran QR, secretos ni enlaces de contraseña; el código de recuperación incluido en la Imagen 27 está oculto. Las figuras Mermaid se renderizaron localmente y se revisaron a tamaño ampliado; las Figuras 1 y 8 se recomiendan en página horizontal.

La regresión aislada fuerza `EMAIL_TRANSPORT=file` y `ZOHO_TRANSPORT=file`, usa credenciales externas vacías y datos temporales. No se leyó ni imprimió `.env.local`, no se envió correo real ni se llamó a Zoho real. No se hizo push ni merge.

## Commits

- `4129dfe` — documentos técnicos, alcance y Figuras 1, 3 y 8.
- `32a8eb0` — resumen de pruebas y capturas actualizadas.

Este reporte se agrega en un commit separado. Todos permanecen locales, sin push.
