import fs from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { DatabaseSync } from "node:sqlite";
import { getDatabasePath } from "@/lib/db/sqlite-runtime";
import { decryptMfaSecretWithKey, encryptMfaSecretWithKey, parseMfaEncryptionKey } from "@/lib/mfa-crypto";
import { decryptIntegrationValue, deriveIntegrationEncryptionKey, encryptIntegrationValue, INTEGRATION_SECRET_KEYS } from "@/lib/integrations/crypto";

type MfaRow = {
  user_id: string;
  secret_ciphertext: string;
  secret_iv: string;
  secret_auth_tag: string;
};

function rotateMfaSecrets(): { mfa: number; integrations: number } {
  loadEnvConfig(process.cwd());
  const previousKey = parseMfaEncryptionKey(process.env.MFA_ENCRYPTION_KEY_ANTERIOR, "MFA_ENCRYPTION_KEY_ANTERIOR");
  const nextKey = parseMfaEncryptionKey(process.env.MFA_ENCRYPTION_KEY, "MFA_ENCRYPTION_KEY");
  const previousIntegrationKey = deriveIntegrationEncryptionKey(previousKey);
  const nextIntegrationKey = deriveIntegrationEncryptionKey(nextKey);
  const databasePath = getDatabasePath();
  if (!fs.existsSync(databasePath)) throw new Error("No existe la base de datos configurada.");

  const backupDirectory = path.join(path.dirname(databasePath), "respaldos");
  fs.mkdirSync(backupDirectory, { recursive: true });
  const timestamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
  const backupPath = path.join(backupDirectory, `antes-rotacion-mfa-${timestamp}.sqlite`);
  const database = new DatabaseSync(databasePath);

  try {
    database.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    database.exec(`VACUUM INTO '${backupPath.replaceAll("'", "''")}'`);
    const update = database.prepare(`
      UPDATE user_mfa
      SET secret_ciphertext = ?, secret_iv = ?, secret_auth_tag = ?
      WHERE user_id = ?
    `);
    const hasIntegrationSettings = Boolean(database.prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'integration_settings'",
    ).get());

    database.exec("BEGIN IMMEDIATE");
    let mfaCount = 0;
    let integrationCount = 0;
    try {
      const rows = database.prepare(`
        SELECT user_id, secret_ciphertext, secret_iv, secret_auth_tag
        FROM user_mfa ORDER BY user_id
      `).all() as MfaRow[];
      for (const row of rows) {
        const secret = decryptMfaSecretWithKey(row, previousKey);
        const encrypted = encryptMfaSecretWithKey(secret, nextKey);
        update.run(
          encrypted.secret_ciphertext,
          encrypted.secret_iv,
          encrypted.secret_auth_tag,
          row.user_id,
        );
      }
      mfaCount = rows.length;
      if (hasIntegrationSettings) {
        const settings = database.prepare(`
          SELECT key, value FROM integration_settings
          WHERE key IN (${INTEGRATION_SECRET_KEYS.map(() => "?").join(", ")})
          ORDER BY key
        `).all(...INTEGRATION_SECRET_KEYS) as Array<{ key: typeof INTEGRATION_SECRET_KEYS[number]; value: string }>;
        const updateSetting = database.prepare("UPDATE integration_settings SET value = ? WHERE key = ?");
        for (const setting of settings) {
          const secret = decryptIntegrationValue(setting.key, setting.value, previousIntegrationKey);
          updateSetting.run(encryptIntegrationValue(setting.key, secret, nextIntegrationKey), setting.key);
        }
        integrationCount = settings.length;
      }
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    return { mfa: mfaCount, integrations: integrationCount };
  } finally {
    database.close();
    previousKey.fill(0);
    nextKey.fill(0);
    previousIntegrationKey.fill(0);
    nextIntegrationKey.fill(0);
  }
}

try {
  const counts = rotateMfaSecrets();
  const output = `${counts.mfa} secretos MFA re-cifrados`;
  console.log(counts.integrations ? `${output}; ${counts.integrations} secretos de integraciones re-cifrados` : output);
} catch (error) {
  const detail = error instanceof Error ? error.message : "error desconocido";
  console.error(`No se pudo completar la rotación MFA: ${detail}`);
  process.exitCode = 1;
}
