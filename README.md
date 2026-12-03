# Conecta Ágil IDC

Plataforma web de **IDC Sistemas Eléctricos** para dar seguimiento al trámite de
interconexión de sistemas fotovoltaicos ante CFE. El expediente avanza en
**8 Gates (G0–G7)** con semáforo de plazos. La meta es bajar el tiempo hasta la
energización de 9 a 4.5 semanas.

| Inicio de sesión | Inicio del Gestor IDC | Avance del cliente |
|---|---|---|
| ![Inicio de sesión](docs/reporte/capturas/01-inicio-sesion.png) | ![Gestor IDC](docs/reporte/capturas/09-gestor-inicio-indicadores.png) | ![Portal del cliente](docs/reporte/capturas/07-portal-avance-gate-5.png) |

## Accesos

| Entorno | Dirección | Datos |
|---|---|---|
| Demo | <https://conecta-agil-idc.vercel.app> | Ficticios; eliges el rol en la portada, sin contraseña |
| Piloto | <https://conecta-agil.tail58d625.ts.net> | Cuentas reales; activo solo cuando el servidor del piloto está encendido |

Ramas: `desarrollo` (trabajo) y `main` (estable).

## Qué hace

- **Cliente:**
  - llena su expediente, sube y corrige documentos y firma el aviso de privacidad;
  - ve el avance por Gate y sus alertas;
  - escribe al Gestor por el chat.
- **Gestor IDC:**
  - da de alta proyectos y revisa requisitos R01–R11 y U01–U17;
  - registra acuse, oficio, contrato, inspección UIIE y cierre;
  - genera los formatos F-01 a F-06;
  - consulta indicadores y reportes CSV.
- **Administrador de seguridad:**
  - administra cuentas, accesos, MFA y recuperación;
  - consulta incidentes, bitácora, integraciones, almacenamiento y plazos por Gate.
  - Nunca ve el contenido de los expedientes.
- **Zoho Projects:**
  - recibe una tarea por Gate y una subtarea por requisito, en un solo sentido;
  - no recibe documentos ni datos sensibles. Ver [docs/ZOHO_MAPEO.md](docs/ZOHO_MAPEO.md).
- **Para todos los perfiles:** español e inglés, modo oscuro y vista para celular.

## Tecnología

Next.js 16 · React 19 · Tailwind 4 · SQLite (`node:sqlite`) · Node.js 26.
Correo con Resend y MFA TOTP con códigos de respaldo.

## Ejecutar en local

```powershell
$env:APP_MODE = 'local'
$env:NEXT_PUBLIC_MODO = 'local'
npm install
npm run db:migrate
npm run build
npm run start:local      # http://localhost:3140
```

- **Base de datos:** `LOCAL_DATA_DIR` define dónde vive la base. Ponla fuera de OneDrive.
- **Acceso por túnel:** si publicas el servidor con un túnel (Tailscale Funnel o Cloudflare), pon su dirección en `PUBLIC_BASE_URL` y `ALLOWED_ORIGINS`.
- **Secretos:** van solo en `.env.local`, que nunca se sube.
- **Estado del servidor:** `GET /api/health`. Los conteos de tablas solo aparecen al consultarlo desde la misma computadora.

## Pruebas

```powershell
npm run lint
npx tsc --noEmit
npm run test:e2e:isolated   # regresión completa con datos ficticios aislados
```

`npm run db:seed` crea usuarios ficticios (`*.demo@example.invalid`). Solo se usa en bases de prueba aisladas, **nunca en la base real**.

## Reglas de datos

- Solo datos ficticios en desarrollo, pruebas, demo y videos.
- Nunca subir `.env.local`, bases SQLite, tokens, claves ni documentos de clientes.

## Más documentación

- [Arquitectura](docs/reporte/ARQUITECTURA.md)
- [Seguridad](docs/reporte/SEGURIDAD.md)
- [Mapa de pantallas](docs/reporte/MAPA_PANTALLAS.md)
- [Resumen de pruebas](docs/reporte/PRUEBAS_RESUMEN.md)
- [Respaldos](docs/RESPALDOS.md)
- [Rotación de claves](docs/SEGURIDAD_ROTACION.md)
- [Corrida de la demo](docs/CORRIDA_DEMO.md)
