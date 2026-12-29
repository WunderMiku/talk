const ENC_PREFIX = "enc:v1:";
const GCM_TAG_BYTES = 16;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(segment: string): Uint8Array<ArrayBuffer> {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const buf = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function resolveMasterCryptoKey(masterKeyRaw: string, nodeEnv: string): Promise<CryptoKey> {
  const trimmed = String(masterKeyRaw || "").trim();
  let secretText: string;
  if (trimmed) {
    secretText = trimmed;
  } else if (nodeEnv === "production") {
    throw new Error(
      "TALK_VAULT_MASTER_KEY is required in production (set it via Cloudflare Workers Secrets: wrangler secret put TALK_VAULT_MASTER_KEY)."
    );
  } else {
    // Deterministic per-process dev key so local tests/dev work smoothly without setup.
    secretText = "talk-dev-vault-key-do-not-use-in-prod";
  }
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secretText));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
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
 * Server-side AES-256-GCM encryption via Web Crypto API, bound to the authenticated user's UID as AAD
 * (so ciphertext cannot be transplanted across user namespaces).
 * Wire format stays byte-for-byte compatible across Cloudflare Workers and local Node.js tests:
 *   enc:v1:<iv_b64url>.<tag_b64url>.<ciphertext_b64url>
 */
export async function encryptSecret(
  plaintext: string,
  uid: string,
  masterKeyRaw: string,
  nodeEnv = "development"
): Promise<string> {
  const clean = String(plaintext || "").trim();
  if (!clean) return "";
  const key = await resolveMasterCryptoKey(masterKeyRaw, nodeEnv);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const combined = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(uid), tagLength: GCM_TAG_BYTES * 8 },
      key,
      encoder.encode(clean)
    )
  );
  const ciphertext = combined.slice(0, combined.length - GCM_TAG_BYTES);
  const tag = combined.slice(combined.length - GCM_TAG_BYTES);
  return `${ENC_PREFIX}${bytesToBase64Url(iv)}.${bytesToBase64Url(tag)}.${bytesToBase64Url(ciphertext)}`;
}

export async function decryptSecret(
  ciphertext: string,
  uid: string,
  masterKeyRaw: string,
  nodeEnv = "development"
): Promise<string> {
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
  const iv = base64UrlToBytes(ivB64);
  const tag = base64UrlToBytes(tagB64);
  const body = base64UrlToBytes(bodyB64);
  const combined = new Uint8Array(body.length + tag.length);
  combined.set(body, 0);
  combined.set(tag, body.length);

  const key = await resolveMasterCryptoKey(masterKeyRaw, nodeEnv);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(uid), tagLength: GCM_TAG_BYTES * 8 },
    key,
    combined
  );
  return decoder.decode(decrypted);
}
