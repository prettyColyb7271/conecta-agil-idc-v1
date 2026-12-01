import { estaEnHorario, hayContacto, siguienteApertura, telHref, textoHorario, validarContacto, whatsappHref } from "../../../lib/contacto";

const horario = validarContacto({ horario: [{ dias: [1, 2, 3, 4, 5], desde: "09:00", hasta: "18:00" }], telefono: "662 000 0000", correo: "contacto@ejemplo.invalid" });
const en = (iso: string, inhabiles: string[] = []) => ({ dentro: estaEnHorario(horario, new Date(iso), inhabiles), siguiente: siguienteApertura(horario, new Date(iso), inhabiles) });
const avisos: string[] = [];
const invalido = validarContacto({
  telefono: "abc", correo: "sin-arroba", respuestaHorasHabiles: -3,
  horario: [{ dias: [1, 8], desde: "18:00", hasta: "09:00" }],
}, (mensaje) => avisos.push(mensaje));

console.log(JSON.stringify({
  martes10: en("2026-12-01T10:00:00-07:00"),
  martes19: en("2026-12-01T19:00:00-07:00"),
  viernes19: en("2026-12-04T19:00:00-07:00"),
  inhabil10: en("2026-12-01T10:00:00-07:00", ["2026-12-01"]),
  lunesInhabilDesdeViernes: en("2026-12-04T19:00:00-07:00", ["2026-12-07"]),
  sabado: en("2026-12-05T10:00:00-07:00"),
  madrugada: en("2026-12-01T06:30:00-07:00"),
  limite18: en("2026-12-01T18:00:00-07:00"),
  invalido: { datos: invalido, avisos, hay: hayContacto(invalido) },
  vacio: { hay: hayContacto(validarContacto({})), dentro: estaEnHorario(validarContacto({}), new Date()) },
  texto: textoHorario(horario),
  hrefs: [telHref("662 000 0000"), whatsappHref("662 000 0001"), telHref("+1 555 000 0000")],
}));
