# Ne0 Tracker

Private, offline-first personal OS as a PWA — plans, habits, focus, journal, notes,
and a full bug-bounty findings tracker (HackerOne, Bugcrowd, YesWeHack, Intigriti,
Buck4Bug, GitHub Security Advisories).

Spec source: `PWA_MIGRATION_GUIDE.md` (screen-by-screen S01–S28, data schema §6,
domain rules §7, security §12, QA §16).

**Status:** all phases built — S01–S28 screens, streak engine, crypto vault,
WebAuthn lock, encrypted account sync, bounty tracker with platform fetch adapters, PWA
install/offline, responsive nav (phone/tablet/desktop). 70 automated tests green.

## Stack

- **Web:** React 18 + Vite + TypeScript (route-level code splitting), Neo design
  system (tokens + components), Dexie 4 (IndexedDB, 30-table schema v1), Zustand,
  vite-plugin-pwa (Workbox precache).
- **Worker:** Cloudflare Worker (Hono) — PWA static hosting, allowlisted bounty
  proxy, D1-backed atomic rate limits, and encrypted sync (D1 metadata + R2 snapshots).
- **Crypto:** WebCrypto AES-256-GCM (AAD-bound), Argon2id vault (hash-wasm),
  WebAuthn platform-auth lock.

## Screens (S01–S28)

Onboarding/lock · Home (12 configurable widgets) · Today (blocks, R-03,
non-negotiables, tasks) · Plans (5-tab detail) · Habits (heatmap, streaks) ·
More hub · Day streak · Insights (+ share poster) · Goals (KR steppers) ·
Trackers · Focus (reload-safe timer) · Weekly review · Pages (widget hosts) ·
Journal (R-04) · Notes (FTS) · Later (R-02) · Library (FSA metadata-only) ·
Search · Reminders (SW notifications) · Import · AI prompts · Backup/export
(encrypted) · Settings · About · **Bounty tracker** (dashboard/detail/connections,
H1+GHSA fetch, file import deduped on platform+ref).

## Layout

```
apps/web          PWA
apps/worker       Cloudflare Worker + wrangler config
packages/neo-ui   Neo component library (design system port)
packages/domain   pure-TS domain logic — 54 tests, zero UI/storage imports
packages/crypto   AES-GCM, Argon2id, vault — 8 tests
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

D1 schema is versioned under `apps/worker/migrations` and applied with
`pnpm --filter @ne0/worker exec wrangler d1 migrations apply tracker-db --remote`.

## Security notes

- `.env` is git-ignored; Worker secrets via `wrangler secret put`.
- Bounty platform tokens are vault-sealed (AES-GCM, AAD per platform), decrypted
  in memory per fetch, sent as one-shot headers through the stateless proxy.
- Sync payloads use AES-GCM. The shared data key is generated on-device and
  wrapped with a shared Argon2id passphrase; only the wrapped key is retained
  server-side after an existing device completes the one-time key migration.
  Sync tokens are SHA-256-hashed in D1 and revocable.
- CSP: `default-src 'self'`, no inline scripts, `connect-src 'self'`, COOP,
  `frame-ancestors 'none'` — applied to every response by the Worker.

## Known deviations from the guide (documented)

- Sync accounts use revocable bearer tokens instead of passkey-verified
  WebAuthn server sessions. Existing installations must connect a device with
  its current sync passphrase once to migrate the legacy server-held key.
- Platform fetch adapters ship with H1 + GHSA live paths; Bugcrowd/YesWeHack/
  Intigriti/Buck4Bug are proxy-allowlisted but need their exact API paths
  verified against current docs before use (file import covers them fully).
- Rest days neither extend nor break streak runs (interpretation documented in
  `packages/domain/src/streak.ts`).
