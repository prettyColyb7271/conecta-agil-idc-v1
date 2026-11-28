import crypto from "node:crypto";
import { parseMfaEncryptionKey } from "@/lib/mfa-crypto";

type IntegrationEnvelope = {
  version: 1;
  ciphertext: string;
  iv: string;
  authTag: string;
};

export const INTEGRATION_SECRET_KEYS = [
  "zoho_client_id",
  "zoho_client_secret",
  "zoho_refresh_token",
  "resend_api_key",
] as const;

export function deriveIntegrationEncryptionKey(masterKey: Buffer): Buffer {
  return Buffer.from(crypto.hkdfSync(
    "sha256",
    masterKey,
    Buffer.alloc(0),
    Buffer.from("conecta-integraciones", "utf8"),
    32,
  ));
}

export function integrationEncryptionKeyFromEnvironment(variableName = "MFA_ENCRYPTION_KEY"): Buffer {
  return deriveIntegrationEncryptionKey(parseMfaEncryptionKey(process.env[variableName], variableName));
}

export function encryptIntegrationValue(name: string, value: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`conecta-integraciones:${name}:v1`, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const envelope: IntegrationEnvelope = {
    version: 1,
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
  return JSON.stringify(envelope);
}

export function decryptIntegrationValue(name: string, envelopeText: string, key: Buffer): string {
  let envelope: IntegrationEnvelope;
  try {
    const parsed: unknown = JSON.parse(envelopeText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    const candidate = parsed as Partial<IntegrationEnvelope>;
    if (candidate.version !== 1 || typeof candidate.ciphertext !== "string" ||
        typeof candidate.iv !== "string" || typeof candidate.authTag !== "string") throw new Error();
    envelope = candidate as IntegrationEnvelope;
  } catch {
    throw new Error("El secreto de integración almacenado tiene un formato inválido.");
  }
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
    decipher.setAAD(Buffer.from(`conecta-integraciones:${name}:v1`, "utf8"));
    decipher.setAuthTag(Buffer.from(envelope.authTag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("No se pudo descifrar un secreto de integración.");
  }
}
