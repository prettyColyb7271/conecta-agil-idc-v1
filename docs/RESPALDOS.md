# Respaldos del almacenamiento local

## Alcance

La pantalla **Almacenamiento** del administrador opera solo en modo local. Muestra espacio y cantidades por folio, nunca rutas de documentos, nombres de archivo, contenido ni enlaces para abrir o descargar documentos. El administrador sí ve y edita la ruta de destino de los respaldos. No cifra la base SQLite ni los documentos en reposo y no programa respaldos automáticos.

## Crear y verificar

1. Abre **Almacenamiento** desde el menú del administrador.
2. Selecciona una carpeta absoluta fuera de `LOCAL_DATA_DIR`, del proyecto y de la raíz del disco. Si eliges OneDrive, la pantalla advierte que los documentos de clientes quedarían en esa nube.
3. Pulsa **Respaldar ahora**. La aplicación crea una copia consistente de SQLite con `VACUUM INTO`, copia los documentos y genera `manifest.json` con SHA-256 y tamaño de cada archivo. Conserva los siete respaldos más recientes en la carpeta configurada.
4. Revisa el estado de verificación en la lista. **Revisar integridad** compara los archivos presentes con sus registros y huellas SHA-256; los resultados se auditan como conteos y códigos de requisito, no con nombres ni contenido.

Un respaldo verificado indica que sus archivos coinciden con el manifiesto; no sustituye una política de retención ni una prueba periódica de restauración.

## Restaurar desde la terminal

No existe botón de restauración en la web. El administrador debe detener la aplicación y confirmar que el puerto de servicio (normalmente `3140`) esté libre. La restauración se niega si el servidor sigue atendiendo en el puerto configurado o si el manifiesto no coincide.

Desde la carpeta del proyecto, ejecuta el comando con la carpeta de respaldo como argumento:

```powershell
npm run storage:restaurar -- "D:\Respaldos\respaldo-AAAA-MM-DD..."
```

El proceso requiere que `LOCAL_DATA_DIR` esté definido en la terminal con la misma ruta absoluta de datos que usa la instancia; el comando no carga `.env.local`. Define únicamente esa ruta antes del comando y no copies ni imprimas `.env.local`. La carpeta de datos restaurada debe quedar fuera de OneDrive, del proyecto y de la raíz del disco. El script prepara y vuelve a verificar la copia antes de sustituir el destino. Si ya existía una carpeta de datos, la conserva con el sufijo `-antes-restauracion-...`; no borres esa copia hasta confirmar que la aplicación inició y que los datos esperados están disponibles.

Después de restaurar, inicia Conecta Ágil con el procedimiento habitual y comprueba `/api/health`. No ejecutes `db:seed` ni `demo:seed` sobre datos reales.

## Regla 3-2-1

Mantén al menos **tres copias** de los datos, en **dos tipos de medio** distintos, con **una copia fuera del sitio**. La pantalla solo conserva hasta siete respaldos en una carpeta configurada; si todos están en el mismo disco, no constituye por sí sola una estrategia 3-2-1. Protege las copias con los controles de acceso y cifrado del sistema operativo y prueba la restauración en una ubicación aislada.

## Por qué una USB no es el servidor

Una USB puede ser un medio para una copia desconectada, pero no es el lugar recomendado para ejecutar la aplicación y mantener la base activa. Puede desconectarse o cambiar de letra, tiene más riesgo de corrupción por extracción y no ofrece por sí sola disponibilidad, protección ni respaldo independiente. Usa un equipo local estable como servidor y conserva la USB desconectada como una de las copias, no como la única ubicación de los datos.
