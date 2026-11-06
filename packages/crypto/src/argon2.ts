/**
 * Passphrase KDF — Argon2id via hash-wasm (guide §8.1: m=64MiB, t=3, p=1).
 * Derives the Key Encryption Key (KEK) that wraps the DEK.
 * Params are recorded in the wrapped-blob header for future upgrade paths (§12).
 */

import { argon2id } from "hash-wasm";

export interface KdfParams {
  algo: "argon2id";
  /** memory in KiB */
  m: number;
  t: number;
  p: number;
}

export const DEFAULT_KDF_PARAMS: KdfParams = { algo: "argon2id", m: 65536, t: 3, p: 1 };

/** Faster params for tests/low-end devices; never used for production vaults. */
export const TEST_KDF_PARAMS: KdfParams = { algo: "argon2id", m: 8192, t: 1, p: 1 };

export async function deriveKek(
  passphrase: string,
  salt: Uint8Array,
  params: KdfParams = DEFAULT_KDF_PARAMS,
): Promise<CryptoKey> {
  const bits = (await argon2id({
    password: passphrase,
    salt,
    parallelism: params.p,
    iterations: params.t,
    memorySize: params.m,
    hashLength: 32,
    outputType: "binary",
  })) as Uint8Array;
  return crypto.subtle.importKey(
    "raw",
    bits as unknown as BufferSource,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}
