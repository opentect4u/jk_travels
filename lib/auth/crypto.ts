/**
 * Browser-side encryption of the password before it leaves the page: RSA-OAEP with SHA-256 using the
 * server's public key (see backend utils/passwordTransport.js). Uses the standard Web Crypto API.
 * Web Crypto only exists on HTTPS pages or http://localhost.
 */
const keyCache = new Map<string, Promise<CryptoKey>>();

export class SecureContextError extends Error {
  constructor() {
    super("Secure login needs HTTPS (or http://localhost). Open the site over HTTPS and try again.");
  }
}

function importKey(pem: string): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new SecureContextError();
  const b64 = pem.replace(/-----(BEGIN|END) PUBLIC KEY-----|\s/g, "");
  const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return subtle.importKey("spki", der, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
}

/** JSON-encode `payload`, encrypt it with the public key and return base64. */
export async function encryptPayload(publicKeyPem: string, payload: object): Promise<string> {
  let key = keyCache.get(publicKeyPem);
  if (!key) keyCache.set(publicKeyPem, (key = importKey(publicKeyPem)));
  const data = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await globalThis.crypto.subtle.encrypt({ name: "RSA-OAEP" }, await key, data);
  let bin = "";
  for (const byte of new Uint8Array(encrypted)) bin += String.fromCharCode(byte);
  return btoa(bin);
}
