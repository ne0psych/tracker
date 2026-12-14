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

export function validateKdfParams(params: KdfParams): void {
  if (params.algo !== "argon2id" || !Number.isInteger(params.m) || params.m < 8192 || params.m > 262144 ||
      !Number.isInteger(params.t) || params.t < 1 || params.t > 10 ||
      !Number.isInteger(params.p) || params.p < 1 || params.p > 4) {
    throw new Error("Unsupported or unsafe Argon2id parameters.");
  }
}

export async function deriveKek(
  passphrase: string,
  salt: Uint8Array,
  params: KdfParams = DEFAULT_KDF_PARAMS,
): Promise<CryptoKey> {
  validateKdfParams(params);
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
