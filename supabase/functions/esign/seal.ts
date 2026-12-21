// The system's seal on an evidence package: Ed25519 over the package's canonical JSON (keys sorted, no spaces), so
// anyone can check it outside Farin with the public key (which the verification page shows). It seals what the
// system recorded; it is not a personal digital signature of the signers and is not presented as one.
//   ESIGN_SEAL_KEY   the private key, PKCS#8 DER in base64 — made once on the server with:
//                    openssl genpkey -algorithm ed25519 -outform DER | base64 -w0
//                    and saved with deploy/server/function-secret.sh ESIGN_SEAL_KEY

/** JSON with object keys in sorted order and no spaces: the same text for the same data, here and in any checker */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null)
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  const o = v as Record<string, unknown>
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0))

export async function sha256Hex(text: string | Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', (typeof text === 'string' ? new TextEncoder().encode(text) : text) as BufferSource)
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** the key from the secret, and its public half (raw, base64) — null when the secret is not set */
export async function sealKey(secret: string | undefined): Promise<{ key: CryptoKey; publicKey: string } | null> {
  if (!secret?.trim()) return null
  const key = await crypto.subtle.importKey('pkcs8', unb64(secret.trim()) as BufferSource, { name: 'Ed25519' }, true, ['sign'])
  const jwk = await crypto.subtle.exportKey('jwk', key)
  return { key, publicKey: b64(unb64(String(jwk.x))) }
}

export async function seal(manifest: unknown, k: { key: CryptoKey; publicKey: string }) {
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.key, new TextEncoder().encode(canonical(manifest))))
  return { alg: 'Ed25519', public_key: k.publicKey, signature: b64(sig), canonical: 'JSON, keys sorted, no spaces (RFC 8785 style)' }
}
