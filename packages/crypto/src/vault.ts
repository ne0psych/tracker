/**
 * Local vault (guide §8.1): a random 256-bit DEK, wrapped with a KEK derived
 * from the user's passphrase via Argon2id. Locking = dropping the DEK handle;
 * only the wrapped blob persists. Unlock re-derives the KEK and unwraps.
 */

import { fromB64, randomBytes, toB64 } from "./b64.js";
import { sealBytes, openBytes } from "./aes.js";
import {
  DEFAULT_KDF_PARAMS,
  TEST_KDF_PARAMS,
  deriveKek,
  type KdfParams,
} from "./argon2.js";

export interface WrappedDek {
  v: 1;
  kdf: KdfParams;
  saltB64: string;
  wrapped: { iv: string; ct: string };
}

export async function createVaultBlob(
  passphrase: string,
  params: KdfParams = DEFAULT_KDF_PARAMS,
): Promise<{ blob: WrappedDek; dek: CryptoKey }> {
  const salt = randomBytes(16);
  const kek = await deriveKek(passphrase, salt, params);
  const rawDek = randomBytes(32);
  const dek = await importDek(rawDek);
  const wrapped = await sealBytes(kek, rawDek);
  return {
    dek,
    blob: { v: 1, kdf: params, saltB64: toB64(salt), wrapped },
  };
}

export async function unlockVaultBlob(
  blob: WrappedDek,
  passphrase: string,
): Promise<CryptoKey> {
  if (blob?.v !== 1 || typeof blob.saltB64 !== "string" || !blob.wrapped ||
      typeof blob.wrapped.iv !== "string" || typeof blob.wrapped.ct !== "string") {
    throw new Error("Invalid vault key envelope.");
  }
  const salt = fromB64(blob.saltB64);
  if (salt.length < 16 || salt.length > 64) throw new Error("Invalid vault salt.");
  const kek = await deriveKek(passphrase, salt, blob.kdf);
  const rawDek = await openBytes(kek, blob.wrapped);
  return importDek(rawDek);
}

export function testKdf(): KdfParams {
  return TEST_KDF_PARAMS;
}

async function importDek(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export const MIN_PASSPHRASE_LENGTH = 8;
