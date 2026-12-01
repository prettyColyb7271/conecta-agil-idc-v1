export const es = {
  comun: {
    guardar: "Guardar",
    cancelar: "Cancelar",
    buscar: "Buscar",
    enviar: "Enviar",
    cerrarSesion: "Cerrar sesión",
    miCuenta: "Mi cuenta",
    miSeguridad: "Mi seguridad",
    ayuda: "Ayuda",
    mensajes: "Mensajes",
    notificaciones: "Notificaciones",
    documentos: "Documentos",
    inicio: "Inicio",
  },
  glosario: {
    expediente: "Expediente",
    folio: "Folio",
    gestor: "Gestor IDC",
    cliente: "Cliente",
    adminSeguridad: "Administrador de seguridad",
    diasHabiles: "Días hábiles",
    diasInhabiles: "Días inhábiles",
    gatesVencidos: "Gates vencidos",
    formatosCfe: "Formatos CFE",
    oficioResolutivo: "Oficio resolutivo",
    mediaTension: "Media tensión (MT)",
    bajaTension: "Baja tensión (BT)",
    avisoPrivacidad: "Aviso de privacidad",
  },
  semaforo: {
    enTiempo: "En tiempo",
    conRiesgo: "Con riesgo",
    atrasado: "Atrasado",
  },
  requisito: {
    observado: "Observado",
    validado: "Validado",
  },
  barra: {
    preguntasFrecuentes: "Preguntas frecuentes",
    escribenos: "Escríbenos",
    cambiarIdioma: "Cambiar a inglés",
  },
  gates: {
    G0: "Registro y captura",
    G1: "Listo para firma",
    G2: "Cita única de firma",
    G3: "UVIE e ingreso a CFE",
    G4: "Oficio resolutivo",
    G5: "Firma de contratos",
    G6: "Inspección UIIE",
    G7: "Medidor y alta",
  },
};

type Ensanchar<T> = { [K in keyof T]: T[K] extends string ? string : Ensanchar<T[K]> };
export type Diccionario = Ensanchar<typeof es>;
