import { describe, expect, it } from "vitest";
import {
  createVaultBlob,
  deriveKek,
  fromB64,
  MIN_PASSPHRASE_LENGTH,
  openText,
  sealText,
  testKdf,
  toB64,
  unlockVaultBlob,
} from "../src/index.js";

describe("AES-256-GCM", () => {
  it("round-trips text", async () => {
    const { dek } = await createVaultBlob("correct horse battery staple", testKdf());
    const sealed = await sealText(dek, "journal entry — private");
    expect(await openText(dek, sealed)).toBe("journal entry — private");
  });

  it("produces fresh IVs (never reuse nonce)", async () => {
    const { dek } = await createVaultBlob("passphrase", testKdf());
    const a = await sealText(dek, "same");
    const b = await sealText(dek, "same");
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it("fails on a wrong key", async () => {
    const a = await createVaultBlob("first passphrase", testKdf());
    const b = await createVaultBlob("second passphrase", testKdf());
    const sealed = await sealText(a.dek, "secret");
    await expect(openText(b.dek, sealed)).rejects.toThrow();
  });
});

describe("vault (§8.1)", () => {
  it("wraps the DEK and unlocks with the right passphrase", async () => {
    const { blob, dek } = await createVaultBlob("correct horse battery staple", testKdf());
    const unlocked = await unlockVaultBlob(blob, "correct horse battery staple");
    const sealed = await sealText(dek, "payload");
    expect(await openText(unlocked, sealed)).toBe("payload");
  });

  it("rejects the wrong passphrase", async () => {
    const { blob } = await createVaultBlob("correct horse battery staple", testKdf());
    await expect(unlockVaultBlob(blob, "wrong passphrase!")).rejects.toThrow();
  });

  it("records KDF params in the header (§12 upgrade path)", async () => {
    const { blob } = await createVaultBlob("passphrase", testKdf());
    expect(blob.kdf.algo).toBe("argon2id");
    expect(blob.v).toBe(1);
    expect(fromB64(blob.saltB64).length).toBe(16);
  });
});

describe("Argon2id KDF", () => {
  it("is deterministic for the same passphrase + salt", async () => {
    const salt = fromB64(toB64(new Uint8Array(16).fill(7)));
    const k1 = await deriveKek("same", salt, testKdf());
    const k2 = await deriveKek("same", salt, testKdf());
    const s1 = await sealText(k1, "x");
    await expect(openText(k2, s1)).resolves.toBe("x");
  });

  it("exposes the minimum passphrase length policy", () => {
    expect(MIN_PASSPHRASE_LENGTH).toBe(8);
  });
});
