# Security Policy — WSS Zero-Knowledge Vault

## Cryptographic Guarantees

- **Zero Server Knowledge:** The API server (`server/`) never receives your Master Password or Encryption Key. Vault payloads stored in `ZkVaultBlob` contain only Base64 AES-256-GCM ciphertext (`ciphertextB64`) and random 12-byte IV (`ivB64`).
- **Domain-Separated Auth:** Cloud accounts authenticate with a separate `authHash` verifier hashed server-side using `scryptSync` + 16-byte random salt and verified with `timingSafeEqual`.
- **Rate Limiting & Anti-IDOR:** Auth routes rate-limit repeated failures per IP + email (`429 Too Many Requests`), and every blob query/mutation enforces `accountId` ownership (`404` on cross-account access).
- **Optimistic Version Locking:** Offline edits carry `clientVersion`; stale writes return `409 Conflict` to prevent silent overwrites across devices.
- **Breach Privacy (*k*-Anonymity):** Password leak checks transmit only the 5-hex-character SHA-1 prefix with `Add-Padding: true`; suffix matching runs locally on-device.
- **Ephemeral Image Scanning:** Credential OCR buffers are processed in memory and discarded immediately after response with zero persistence or payload logging.

## Environment Secret Hygiene

Never commit `.env`, `.env.local`, `mobile-app/.env`, `server/.env`, `.secrets/`, or mobile signing keystores. All secret patterns are blocked in `.gitignore`.

## Reporting a Vulnerability

If you discover a security issue, please report it privately to `security@websocialstudio.com` before public disclosure.
