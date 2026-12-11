const KEY_DOMAIN_PREFIX = "pradeep:whatsapp-token:v2:";

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function deriveAesKey(
  secretMaterial: string,
  usage: KeyUsage,
  domainSeparated: boolean
): Promise<CryptoKey> {
  const material = domainSeparated ? `${KEY_DOMAIN_PREFIX}${secretMaterial}` : secretMaterial;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, [usage]);
}

export async function encryptTokenV2(plaintext: string, dedicatedSecret: string): Promise<string> {
  const key = await deriveAesKey(dedicatedSecret, "encrypt", true);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return `aesgcm:v2:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

export interface SecretCandidate {
  secret: string;
  label: string;
}

export async function decryptStoredTokenWithFallback(
  stored: string,
  candidates: SecretCandidate[]
): Promise<{
  token: string | null;
  needsRotation: boolean;
  detectedFormat: "legacy_plaintext" | "aesgcm_v1" | "aesgcm_v2" | "unknown";
}> {
  if (!stored) {
    return { token: null, needsRotation: false, detectedFormat: "unknown" };
  }

  if (stored.startsWith("legacy:")) {
    const token = stored.slice("legacy:".length).trim() || null;
    return { token, needsRotation: Boolean(token), detectedFormat: "legacy_plaintext" };
  }

  if (stored.startsWith("aesgcm:v2:")) {
    const parts = stored.split(":");
    if (parts.length !== 4) {
      return { token: null, needsRotation: false, detectedFormat: "unknown" };
    }
    const iv = base64ToBytes(parts[2]);
    const ciphertext = base64ToBytes(parts[3]);
    for (let idx = 0; idx < candidates.length; idx++) {
      const cand = candidates[idx];
      if (!cand.secret) continue;
      try {
        const key = await deriveAesKey(cand.secret, "decrypt", true);
        const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
        const token = new TextDecoder().decode(plainBuf).trim() || null;
        if (token) {
          return {
            token,
            needsRotation: idx > 0,
            detectedFormat: "aesgcm_v2",
          };
        }
      } catch {
        // Try next candidate key
      }
    }
    return { token: null, needsRotation: false, detectedFormat: "aesgcm_v2" };
  }

  if (stored.startsWith("aesgcm:")) {
    const parts = stored.split(":");
    if (parts.length !== 3) {
      return { token: null, needsRotation: false, detectedFormat: "unknown" };
    }
    const iv = base64ToBytes(parts[1]);
    const ciphertext = base64ToBytes(parts[2]);
    for (const cand of candidates) {
      if (!cand.secret) continue;
      try {
        const key = await deriveAesKey(cand.secret, "decrypt", false);
        const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
        const token = new TextDecoder().decode(plainBuf).trim() || null;
        if (token) {
          return {
            token,
            needsRotation: true,
            detectedFormat: "aesgcm_v1",
          };
        }
      } catch {
        // Try next candidate key
      }
    }
    return { token: null, needsRotation: true, detectedFormat: "aesgcm_v1" };
  }

  return { token: null, needsRotation: false, detectedFormat: "unknown" };
}
