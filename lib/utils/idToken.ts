/**
 * Opaque tokens for record ids in admin URLs, so the address bar shows  /admin/master/companies/Zk3q…/edit  instead of  …/companies/1/edit.
 * Encrypted and decrypted here in the frontend (Web Crypto, AES-256-GCM); the backend still receives the plain numeric id.
 *
 *   const ref = await encodeId("branch", 12);       // put in a link
 *   const id  = await decodeId("branch", ref);      // 12, or null when the token is not valid for a branch
 *
 * The token is tied to its entity ("branch"), so a token copied from one screen cannot open another kind of record, and any
 * edited / truncated token fails GCM authentication and decodes to null.
 *
 * IMPORTANT: this hides ids from casual viewing and stops id-guessing in the URL. It is NOT access control: the key ships to the browser
 * (a frontend can never keep a key secret), so authorisation must stay on the backend, which already checks role and branch scope on every call.
 * Set NEXT_PUBLIC_ID_KEY in .env to your own random string; changing it invalidates old bookmarked links.
 * Needs a secure context (https or http://localhost) - the same requirement as the encrypted login.
 */
const KEY_SOURCE = process.env.NEXT_PUBLIC_ID_KEY || "jk-travels-admin-id-token-default-key";
const IV_BYTES = 12;

let keyPromise: Promise<CryptoKey> | null = null;
const getKey = () =>
  (keyPromise ??= crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(KEY_SOURCE))
    .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"])));

const toBase64Url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (text: string) => {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

/** Same id -> same token for the whole session (stable links; no new token on every re-render). */
const cache = new Map<string, Promise<string>>();

export function encodeId(entity: string, id: number): Promise<string> {
  const k = `${entity}:${id}`;
  let token = cache.get(k);
  if (!token) {
    token = (async () => {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const data = new TextEncoder().encode(JSON.stringify({ e: entity, i: id }));
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await getKey(), data));
      const out = new Uint8Array(IV_BYTES + sealed.length);
      out.set(iv);
      out.set(sealed, IV_BYTES);
      return toBase64Url(out);
    })();
    cache.set(k, token);
  }
  return token;
}

/** The numeric id inside a token made for `entity`, or null if the token is malformed, tampered with or made for something else. */
export async function decodeId(entity: string, token: string): Promise<number | null> {
  try {
    const bytes = fromBase64Url(decodeURIComponent(token));
    if (bytes.length <= IV_BYTES + 16) return null;
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, IV_BYTES) }, await getKey(), bytes.slice(IV_BYTES));
    const { e, i } = JSON.parse(new TextDecoder().decode(plain)) as { e?: unknown; i?: unknown };
    return e === entity && Number.isInteger(i) && (i as number) > 0 ? (i as number) : null;
  } catch {
    return null;
  }
}

/** Does this URL part look like a token (long, URL-safe, not a word)? Used so breadcrumbs never print one. */
export const looksLikeToken = (part: string) => /^[A-Za-z0-9_-]{24,}$/.test(part);

/** For ServerDataTable's `transformRows`: adds `ref` (the token) to every row, from row.id. */
export const withRefs =
  (entity: string) =>
  async <T extends { id: number }>(rows: T[]): Promise<(T & { ref: string })[]> =>
    Promise.all(rows.map(async (r) => ({ ...r, ref: await encodeId(entity, r.id) })));
