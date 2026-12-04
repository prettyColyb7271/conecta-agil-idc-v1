export const AVISO_VERSION = "0.2-borrador";
export const AVISO_FECHA = "[CONFIRMAR fecha de publicación]";
export const AVISO_ES_BORRADOR = AVISO_VERSION.endsWith("-borrador");

// Resumen que el cliente lee y acepta en su portal. Le habla directo al cliente.
export const AVISO_RESUMEN = [
  "IDC Sistemas Eléctricos es responsable de los datos que nos compartes en esta plataforma.",
  "Te pedimos tu nombre, correo, teléfono (opcional), RFC, número de servicio de CFE (RPU), los datos técnicos de tu instalación y los documentos del trámite, como tu identificación.",
  "Usamos esa información para armar tu solicitud de interconexión ante CFE, preparar los formatos que vas a firmar y avisarte cómo avanza tu trámite.",
  "Tus documentos solo los revisa el personal de IDC que lleva tu trámite; el administrador de la plataforma no tiene acceso a ellos. A CFE y a la unidad de inspección (UVIE/UIIE) solo les entregamos lo que el trámite pide.",
  "Para el seguimiento interno usamos Zoho, que solo recibe tu nombre, correo, teléfono si lo diste y tu número de folio. Los avisos por correo se envían con Resend. Ninguno de los dos recibe tus documentos, tu RFC ni tu identificación.",
  "Guardamos un registro de los accesos a tu cuenta para protegerla. No compartas tu contraseña con nadie; si quieres más seguridad, puedes activar la verificación en dos pasos.",
  "Puedes pedir ver, corregir o borrar tus datos, o retirar tu consentimiento, escribiéndole a tu Gestor IDC por el chat de la plataforma. Si lo retiras, es posible que no podamos continuar tu trámite.",
] as const;

export const AVISO_RESUMEN_EN = [
  "IDC Sistemas Eléctricos is responsible for the data you share with us on this platform.",
  "We ask for your name, email, phone number (optional), RFC (tax ID), CFE service number (RPU), the technical details of your installation and the documents for your application, such as your ID.",
  "We use this information to put together your interconnection request with CFE, prepare the forms you will sign and keep you posted on how your application is going.",
  "Your documents are reviewed only by the IDC staff handling your application; the platform administrator cannot see them. CFE and the inspection unit (UVIE/UIIE) receive only what the application requires.",
  "For internal follow-up we use Zoho, which only receives your name, email, phone number if you gave one, and your case number. Email notices are sent through Resend. Neither of them receives your documents, your RFC or your ID.",
  "We keep a record of sign-ins to your account to protect it. Never share your password; for extra security, you can turn on two-step verification.",
  "You can ask to see, correct or delete your data, or withdraw your consent, by writing to your IDC Case Manager in the platform chat. If you withdraw it, we may not be able to continue your application.",
] as const;
