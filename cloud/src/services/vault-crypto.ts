import crypto from "node:crypto";

const ENC_PREFIX = "enc:v1:";
let devFallbackKey: Buffer | null = null;

function resolveMasterKeyBytes(masterKeyRaw: string, nodeEnv: string): Buffer {
  const trimmed = String(masterKeyRaw || "").trim();
  if (trimmed) {
    return crypto.createHash("sha256").update(trimmed, "utf8").digest();
  }
  if (nodeEnv === "production") {
    throw new Error("TALK_VAULT_MASTER_KEY is required in production (mount it from Google Cloud Secret Manager).");
  }
  if (!devFallbackKey) {
    // Deterministic per-process dev key so local tests/dev work smoothly without setup.
    devFallbackKey = crypto.createHash("sha256").update("talk-dev-vault-key-do-not-use-in-prod").digest();
  }
  return devFallbackKey;
}

export function isVaultMasterKeyConfigured(masterKeyRaw: string): boolean {
  return String(masterKeyRaw || "").trim().length >= 16;
}

export function maskApiKey(rawKey: string): string {
  const clean = String(rawKey || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••";
  const prefix = clean.slice(0, 3);
  const suffix = clean.slice(-4);
  return `${prefix}••••${suffix}`;
}

/**
 * Server-side AES-256-GCM encryption bound to the authenticated user's UID as AAD
 * (so ciphertext cannot be transplanted across user namespaces).
 */
export function encryptSecret(plaintext: string, uid: string, masterKeyRaw: string, nodeEnv = "development"): string {
  const clean = String(plaintext || "").trim();
  if (!clean) return "";
  const key = resolveMasterKeyBytes(masterKeyRaw, nodeEnv);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(uid, "utf8"));
  const encrypted = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(ciphertext: string, uid: string, masterKeyRaw: string, nodeEnv = "development"): string {
  const raw = String(ciphertext || "").trim();
  if (!raw) return "";
  if (!raw.startsWith(ENC_PREFIX)) {
    throw new Error("Unsupported vault ciphertext format");
  }
  const parts = raw.slice(ENC_PREFIX.length).split(".");
  if (parts.length !== 3) {
    throw new Error("Corrupted vault ciphertext");
  }
  const [ivB64, tagB64, bodyB64] = parts;
  const key = resolveMasterKeyBytes(masterKeyRaw, nodeEnv);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
  decipher.setAAD(Buffer.from(uid, "utf8"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(bodyB64, "base64url")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}
