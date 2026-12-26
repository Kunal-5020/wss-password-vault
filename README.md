# WSS Zero-Knowledge Vault

Open-architecture, zero-knowledge personal password, payment card, crypto wallet, 2FA (TOTP), and private notes manager by **Web Social Studio**.

---

## Core Security Architecture

Every sensitive credential is **encrypted strictly on the user's device** before touching storage or the network:

1. **On-Device Key Derivation:**
   - Derives two domain-separated 256-bit keys locally from your Email + Master Password:
     - **Encryption Key (`wss-zk-enc:<email>`)** — stays strictly on your phone. Never transmitted or stored on any server.
     - **Auth Verifier (`wss-zk-auth:<email>`)** — sent to the server only if you choose **Encrypted Cloud Sync**, where it is hashed again with per-user random salt + `scryptSync`.
2. **AES-256-GCM Authenticated Encryption:**
   - Every login, card, wallet seed phrase, TOTP secret, or note is encrypted with a fresh 96-bit random IV via `@noble/ciphers` (`gcm`).
3. **Storage Modes (Switch Anytime):**
   - **Phone Only (100% Offline):** Ciphertext blobs stay exclusively inside hardware-backed iOS Keychain / Android Keystore (`expo-secure-store`), protected by an encrypted canary verifier.
   - **Encrypted Cloud Sync:** Stores opaque ciphertext blobs + version history in PostgreSQL (`Prisma`), preventing plaintext access even by the server owner.
4. **Zero-Knowledge Breach Watch (*k*-Anonymity):**
   - Checks passwords against an offline common-password dictionary and optionally queries public breach databases sending **only the first 5 characters of a SHA-1 hash** (`Add-Padding: true`). Plaintext passwords and full hashes never leave your phone.
5. **Ephemeral Credential Photo/Screenshot OCR:**
   - Uses camera/photo picker + stateless in-memory OCR (`POST /api/v1/zk-vault/scan-credential`) to extract usernames/passwords into the on-device form. Uploaded images and extracted text are **never written to disk or database**.

---

## Repository Structure

```text
password-vault-app/
├── mobile-app/        # Expo SDK 58 / React Native Android & iOS mobile app
├── server/            # NestJS + Prisma + PostgreSQL zero-knowledge sync API
├── contracts/         # Shared Zod validation schemas (@wss-vault/contracts)
├── browser-extension/ # Chromium Manifest V3 autofill extension
├── docs/              # UI architecture & security documentation
├── docker-compose.yml # Local PostgreSQL 16 setup
└── .env.example       # Template environment variables (never commit .env)
```

---

## Quick Start (Local Development)

1. Copy `.env.example` to `.env` (and set `mobile-app/.env` for your local LAN IP when using Expo Go):
   ```powershell
   copy .env.example .env
   ```
2. Start local PostgreSQL & install dependencies:
   ```powershell
   docker compose up -d
   npm install
   npm run db:generate
   npm run db:migrate
   ```
3. Run the API server & Expo mobile app:
   ```powershell
   npm run dev:server
   npm run dev:mobile
   ```
4. Verify types & tests:
   ```powershell
   npm run typecheck
   npm run test
   ```

See [SECURITY.md](./SECURITY.md) for threat model, vulnerability reporting, and zero-knowledge guarantees.
