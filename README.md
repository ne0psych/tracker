# Ne0 Tracker

Private, offline-first personal OS as a PWA — plans, habits, focus, journal, notes,
and a full bug-bounty findings tracker (HackerOne, Bugcrowd, YesWeHack, Intigriti,
Buck4Bug, GitHub Security Advisories).

Spec source: `PWA_MIGRATION_GUIDE.md` (screen-by-screen S01–S28, data schema §6,
domain rules §7, security §12, QA §16).

## Stack

- **Web:** React 18 + Vite + TypeScript, Tailwind v4 on Neo design tokens, Dexie 4
  (IndexedDB), Zustand, vite-plugin-pwa (Workbox).
- **Worker:** Cloudflare Worker (Hono) — PWA static hosting, bounty proxy passthrough,
  opt-in E2EE sync BFF.
- **Storage (server):** D1 (identity/sync index), R2 (E2EE blobs), KV (rate limiting).
- **Crypto:** WebCrypto AES-256-GCM + Argon2id (hash-wasm) + WebAuthn PRF.

## Layout

```
apps/web          PWA
apps/worker       Cloudflare Worker + wrangler config
packages/neo-ui   Neo component library (design system port)
packages/domain   pure-TS domain logic (streak, recurrence, bounty) — no UI/storage
packages/crypto   AES-GCM, Argon2id, vault
```

## Setup

```sh
pnpm install
cp .env.example .env   # fill CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
pnpm test
pnpm dev:web
```

## Deploy

```sh
pnpm build
pnpm deploy:worker   # wrangler deploy → tracker.bharathj.me
```

Secrets: `.env` is git-ignored; Worker secrets via `wrangler secret put`.
The Cloudflare account used here is separate from any other account on this machine;
Wrangler authenticates via scoped env-var token only (`wrangler login` is never used).
