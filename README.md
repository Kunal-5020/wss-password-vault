# ZeroKeep

100% offline, zero-knowledge personal password, payment card, crypto wallet, 2FA (TOTP), and private notes mobile app by **Web Social Studio**.

---

## Core Security Architecture

Every sensitive credential stays **encrypted strictly on your phone** with zero servers, zero accounts, and zero background network requests:

1. **Hardware-Backed On-Device Storage:**
   - Secrets and keys are stored exclusively inside hardware-backed iOS Keychain / Android Keystore (`expo-secure-store`).
2. **AES-256-GCM Authenticated Encryption:**
   - Every login, card, wallet seed phrase, TOTP secret, or note is encrypted with a fresh 96-bit random IV via `@noble/ciphers` (`gcm`).
3. **Optional App Lock:**
   - Choose **No Lock**, **Device Screen Lock / Biometrics** (`expo-local-authentication`), or an **App Lock Password / PIN** verified via PBKDF2-SHA256 + encrypted canary.
4. **Encrypted Device Transfer (Export / Import):**
   - Move vaults across phones using password-protected `zerokeep-backup-v1` JSON envelopes encrypted with PBKDF2-SHA256 + AES-256-GCM.
5. **Offline Security Health & TOTP:**
   - Password strength, reuse, and common-password checks run completely locally in device memory, alongside built-in RFC 6238 TOTP code generation.

---

## Repository Structure

```text
password-vault-app/
├── mobile-app/        # Expo SDK 58 / React Native Android & iOS mobile app
├── docs/              # Mobile UI architecture documentation
├── package.json       # Workspace root
└── tsconfig.base.json # Shared TypeScript configuration
```

---

## Quick Start (Local Development)

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Run the Expo mobile app:
   ```powershell
   npm run dev:mobile
   ```
3. Verify types & tests:
   ```powershell
   npm run typecheck
   npm run test
   ```

See [SECURITY.md](./SECURITY.md) for threat model, vulnerability reporting, and zero-knowledge guarantees.
