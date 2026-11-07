/**
 * AES-256-GCM primitives (guide §8.1 / §12).
 * Wire format for sealed payloads: iv(12) || ciphertext+tag.
 * Record encryption binds the ciphertext to its storage key via AAD,
 * so payloads cannot be swapped between records.
 */

import { fromB64, randomBytes, toB64 } from "./b64.js";

const IV_LENGTH = 12;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Build AES-GCM params. Some engines reject `additionalData: undefined` when
 * the property is explicitly present — so only set it when there is one.
 */
function gcmParams(iv: Uint8Array, aad?: string): AesGcmParams {
  const params: AesGcmParams = { name: "AES-GCM", iv: iv as unknown as BufferSource };
  if (aad !== undefined) {
    params.additionalData = encoder.encode(aad) as unknown as BufferSource;
  }
  return params;
}

export async function importAesKey(raw: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw as unknown as BufferSource, { name: "AES-GCM" }, false, usages);
}

export interface Sealed {
  iv: string;
  ct: string;
}

export async function sealBytes(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad?: string,
): Promise<Sealed> {
  const iv = randomBytes(IV_LENGTH);
  const ct = await crypto.subtle.encrypt(gcmParams(iv, aad), key, plaintext as unknown as BufferSource);
  return { iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

export async function openBytes(
  key: CryptoKey,
  sealed: Sealed,
  aad?: string,
): Promise<Uint8Array> {
  const pt = await crypto.subtle.decrypt(
    gcmParams(fromB64(sealed.iv), aad),
    key,
    fromB64(sealed.ct) as unknown as BufferSource,
  );
  return new Uint8Array(pt);
}

export async function sealText(key: CryptoKey, text: string, aad?: string): Promise<Sealed> {
  return sealBytes(key, encoder.encode(text), aad);
}

export async function openText(key: CryptoKey, sealed: Sealed, aad?: string): Promise<string> {
  return decoder.decode(await openBytes(key, sealed, aad));
}

/** New random 256-bit data-encryption key, non-extractable once imported. */
export async function generateDek(): Promise<CryptoKey> {
  const raw = randomBytes(32);
  return importAesKey(raw, ["encrypt", "decrypt"]);
}
