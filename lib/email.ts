import "server-only";

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getLocalDataDir } from "@/lib/adapters/config";
import { getEmailTransport, getIntegrationValue } from "@/lib/integrations/settings";

type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

function fromAddress(transport: string): string {
  const value = getIntegrationValue("email_from")?.trim();
  if (!value && transport === "file") return "Conecta Agil <no-reply@example.invalid>";
  if (!value) throw new Error("EMAIL_FROM no está configurado.");
  return value;
}

async function sendToFile(message: EmailMessage): Promise<void> {
  const root = getLocalDataDir();
  const outbox = path.join(root, "outbox-email");
  await fs.mkdir(outbox, { recursive: true });
  const filename = `${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${crypto.randomUUID()}.json`;
  await fs.writeFile(path.join(outbox, filename), JSON.stringify({
    from: fromAddress("file"),
    ...message,
    created_at: new Date().toISOString(),
  }, null, 2), "utf8");
}

async function sendToResend(message: EmailMessage): Promise<void> {
  const apiKey = getIntegrationValue("resend_api_key")?.trim();
  if (!apiKey) throw new Error("RESEND_API_KEY no está configurada.");
  const endpoint = getIntegrationValue("resend_api_url")?.trim() || "https://api.resend.com/emails";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: fromAddress("resend"), to: [message.to], subject: message.subject, text: message.text, html: message.html }),
  });
  if (!response.ok) throw new Error(`Resend rechazó el correo (HTTP ${response.status}).`);
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(message.to)) throw new Error("Destinatario de correo inválido.");
  const transport = getEmailTransport();
  if (transport === "file") return sendToFile(message);
  if (transport === "resend") return sendToResend(message);
}

export async function sendResendTestEmail(to: string): Promise<void> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error("Destinatario de correo inválido.");
  const apiKey = getIntegrationValue("resend_api_key")?.trim();
  if (!apiKey) throw new Error("RESEND_API_KEY no está configurada.");
  const from = fromAddress("resend");
  const response = await fetch(getIntegrationValue("resend_api_url")?.trim() || "https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Prueba de conexión de Conecta Ágil IDC",
      text: "Este es un mensaje de prueba solicitado desde la configuración de Conecta Ágil IDC.",
    }),
  });
  if (!response.ok) throw new Error(`Resend rechazó el correo (HTTP ${response.status}).`);
}
