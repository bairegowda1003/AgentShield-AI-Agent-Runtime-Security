/**
 * Local development / test Ed25519 key helper for AgentShield Identity Studio.
 *
 * SECURITY BOUNDARIES:
 * - Intended strictly for local development/testing when backend env !== 'production'.
 * - Private keys remain strictly client-side (in memory + sessionStorage) and are
 *   NEVER transmitted in any API request or persisted to the backend database.
 * - Challenge signing encodes the exact canonical challenge string as UTF-8 bytes
 *   without trimming or altering line endings (`\n`).
 */

export interface LocalTestEd25519Keypair {
  publicKeyPem: string;
  privateKeyPem: string;
  fingerprint: string;
  privateKey: CryptoKey;
}

export interface RetainedLocalTestKey {
  fingerprint: string;
  publicKeyPem: string;
  privateKeyPem: string;
  label?: string;
  createdAt: string;
}

export const LOCAL_TEST_KEYS_STORAGE_KEY = 'agentshield.dev.testEd25519Keys';

const ED25519_SPKI_PREFIX_HEX = '302a300506032b6570032100';
const memoryTestKeyStore = new Map<string, RetainedLocalTestKey>();

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto is unavailable in this environment.');
  }
  return subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.trim();
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function wrapPem(derBytes: Uint8Array, label: 'PUBLIC KEY' | 'PRIVATE KEY'): string {
  const b64 = bytesToBase64(derBytes);
  const lines = b64.match(/.{1,64}/g)?.join('\n') ?? b64;
  return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----`;
}

function unwrapPem(pemText: string, expectedLabel: 'PUBLIC KEY' | 'PRIVATE KEY'): Uint8Array {
  const header = `-----BEGIN ${expectedLabel}-----`;
  const footer = `-----END ${expectedLabel}-----`;
  const trimmed = pemText.trim();
  if (!trimmed.includes(header) || !trimmed.includes(footer)) {
    throw new Error(`Expected PEM block wrapped in ${header} / ${footer}.`);
  }
  const body = trimmed
    .replace(header, '')
    .replace(footer, '')
    .replace(/\s+/g, '');
  if (!body) {
    throw new Error(`Empty PEM body for ${expectedLabel}.`);
  }
  return base64ToBytes(body);
}

/**
 * Enable local browser test-key tools only outside production deployments.
 */
export function canUseLocalTestKeyTools(
  backendEnv?: string | null,
  isDevRuntime?: boolean
): boolean {
  if (backendEnv && backendEnv.toLowerCase() === 'production') {
    return false;
  }
  const viteDev =
    typeof isDevRuntime === 'boolean'
      ? isDevRuntime
      : Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (backendEnv && backendEnv.toLowerCase() === 'development') {
    return viteDev || backendEnv.toLowerCase() === 'development';
  }
  return viteDev;
}

/**
 * Compute canonical `sha256:<hex64>` fingerprint from raw 32-byte Ed25519 SPKI key,
 * matching backend `parse_and_canonicalize_ed25519_public_key`.
 */
export async function computeEd25519SpkiFingerprint(spkiDer: ArrayBuffer | Uint8Array): Promise<string> {
  const spkiBytes = spkiDer instanceof Uint8Array ? spkiDer : new Uint8Array(spkiDer);
  if (spkiBytes.length !== 44) {
    throw new Error(`Unexpected Ed25519 SPKI length: ${spkiBytes.length}`);
  }
  const prefixHex = bytesToHex(spkiBytes.slice(0, 12));
  if (prefixHex !== ED25519_SPKI_PREFIX_HEX) {
    throw new Error('Unsupported SPKI prefix; expected Ed25519 public key.');
  }
  const rawPublicKey = spkiBytes.slice(12);
  const digest = await getSubtleCrypto().digest('SHA-256', rawPublicKey);
  return `sha256:${bytesToHex(new Uint8Array(digest))}`;
}

/**
 * Generate an extractable Ed25519 keypair strictly for local development/testing.
 * Public key is formatted as SPKI PEM; private key is formatted as PKCS#8 PEM.
 */
export async function generateLocalTestEd25519Keypair(): Promise<LocalTestEd25519Keypair> {
  const subtle = getSubtleCrypto();
  const pair = (await subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  )) as CryptoKeyPair;

  const spkiBuffer = await subtle.exportKey('spki', pair.publicKey);
  const pkcs8Buffer = await subtle.exportKey('pkcs8', pair.privateKey);
  const spkiBytes = new Uint8Array(spkiBuffer);
  const pkcs8Bytes = new Uint8Array(pkcs8Buffer);

  const fingerprint = await computeEd25519SpkiFingerprint(spkiBytes);
  return {
    publicKeyPem: wrapPem(spkiBytes, 'PUBLIC KEY'),
    privateKeyPem: wrapPem(pkcs8Bytes, 'PRIVATE KEY'),
    fingerprint,
    privateKey: pair.privateKey,
  };
}

/**
 * Sign the exact canonical UTF-8 bytes of a challenge message using Ed25519
 * and return a Base64-encoded 64-byte signature compatible with POST /agents/{id}/verify.
 */
export async function signChallengeWithEd25519(
  challengeText: string,
  privateKeyInput: CryptoKey | string
): Promise<string> {
  if (!challengeText) {
    throw new Error('Canonical challenge text is required before signing.');
  }
  const subtle = getSubtleCrypto();

  let signingKey: CryptoKey;
  if (typeof privateKeyInput === 'string') {
    const pkcs8Bytes = unwrapPem(privateKeyInput, 'PRIVATE KEY');
    const pkcs8Copy = new Uint8Array(pkcs8Bytes.length);
    pkcs8Copy.set(pkcs8Bytes);
    signingKey = await subtle.importKey(
      'pkcs8',
      pkcs8Copy.buffer,
      { name: 'Ed25519' },
      false,
      ['sign']
    );
  } else {
    signingKey = privateKeyInput;
  }

  // Exact UTF-8 bytes with zero trimming or newline rewriting
  const payloadBytes = new TextEncoder().encode(challengeText);
  const sigBuffer = await subtle.sign({ name: 'Ed25519' }, signingKey, payloadBytes);
  const sigBytes = new Uint8Array(sigBuffer);
  if (sigBytes.length !== 64) {
    throw new Error(`Unexpected Ed25519 signature length: ${sigBytes.length}`);
  }
  return bytesToBase64(sigBytes);
}

/**
 * Verify a Base64-encoded Ed25519 signature against exact UTF-8 challenge bytes and SPKI PEM.
 */
export async function verifyEd25519SignatureLocal(
  challengeText: string,
  signatureB64: string,
  publicKeyPem: string
): Promise<boolean> {
  try {
    const subtle = getSubtleCrypto();
    const spkiBytes = unwrapPem(publicKeyPem, 'PUBLIC KEY');
    const spkiCopy = new Uint8Array(spkiBytes.length);
    spkiCopy.set(spkiBytes);
    const verifyKey = await subtle.importKey(
      'spki',
      spkiCopy.buffer,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    const sigBytes = base64ToBytes(signatureB64);
    if (sigBytes.length !== 64) return false;
    const sigCopy = new Uint8Array(sigBytes.length);
    sigCopy.set(sigBytes);
    const payloadBytes = new TextEncoder().encode(challengeText);
    return await subtle.verify({ name: 'Ed25519' }, verifyKey, sigCopy.buffer, payloadBytes);
  } catch {
    return false;
  }
}

function readSessionKeyMap(): Record<string, RetainedLocalTestKey> {
  const result: Record<string, RetainedLocalTestKey> = {};
  for (const [fp, entry] of memoryTestKeyStore.entries()) {
    result[fp] = entry;
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(LOCAL_TEST_KEYS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, RetainedLocalTestKey>;
        if (parsed && typeof parsed === 'object') {
          for (const [fp, entry] of Object.entries(parsed)) {
            if (entry && typeof entry.privateKeyPem === 'string' && typeof entry.fingerprint === 'string') {
              result[fp] = entry;
              memoryTestKeyStore.set(fp, entry);
            }
          }
        }
      }
    }
  } catch {
    // Fallback cleanly to in-memory map if sessionStorage is restricted
  }
  return result;
}

function writeSessionKeyMap(map: Record<string, RetainedLocalTestKey>): void {
  memoryTestKeyStore.clear();
  for (const [fp, entry] of Object.entries(map)) {
    memoryTestKeyStore.set(fp, entry);
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (Object.keys(map).length === 0) {
        window.sessionStorage.removeItem(LOCAL_TEST_KEYS_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(LOCAL_TEST_KEYS_STORAGE_KEY, JSON.stringify(map));
      }
    }
  } catch {
    // Ignore restricted sessionStorage failures
  }
}

export function saveLocalTestKey(record: RetainedLocalTestKey): void {
  const map = readSessionKeyMap();
  map[record.fingerprint] = record;
  writeSessionKeyMap(map);
}

export function getLocalTestKeyByFingerprint(fingerprint: string): RetainedLocalTestKey | null {
  if (!fingerprint) return null;
  const map = readSessionKeyMap();
  return map[fingerprint] ?? null;
}

export function removeLocalTestKey(fingerprint: string): void {
  if (!fingerprint) return;
  const map = readSessionKeyMap();
  delete map[fingerprint];
  writeSessionKeyMap(map);
}

export function listRetainedLocalTestKeys(): RetainedLocalTestKey[] {
  return Object.values(readSessionKeyMap());
}
