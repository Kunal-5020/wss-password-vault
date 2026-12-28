# Security Policy — ZeroKeep

## Cryptographic & Offline Guarantees

- **100% Offline Mobile App:** ZeroKeep has no backend server, no user accounts, no analytics, and makes zero background network requests.
- **On-Device Encryption:** All vault entries are encrypted locally using AES-256-GCM (`@noble/ciphers`) with a fresh 12-byte random IV per item and stored inside iOS Keychain / Android Keystore (`expo-secure-store`, `android.allowBackup: false`).
- **App Lock Verification:** Optional app lock passwords are verified locally using PBKDF2-SHA256 against an encrypted canary record.
- **Encrypted Transfer Backups:** Exported backups (`zerokeep-backup-v1`) use a random 16-byte salt, PBKDF2-SHA256 key derivation, and AES-256-GCM authenticated encryption with a user-supplied passphrase.
- **Clipboard Hygiene:** Copied secrets can auto-clear after 30 seconds when enabled in Settings.

## Secret & Signing Hygiene

Never commit `.env`, `.env.*`, `.secrets/`, `google-services.json`, `GoogleService-Info.plist`, or mobile release signing keystores. Secret patterns are excluded in `.gitignore`.

## Reporting a Vulnerability

If you discover a security issue, please report it privately to `security@websocialstudio.com` before public disclosure.
