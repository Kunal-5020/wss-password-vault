# ZeroKeep — Mobile UI, Motion & Architecture Plan

## 1. Product Architecture (100% Offline Phone-Only Vault)
ZeroKeep is a standalone Expo SDK 58 / React Native mobile password, payment card, crypto wallet, 2FA (TOTP), and private notes manager with **zero backend servers, zero accounts, and zero background network requests**.

- **On-Device Keystore / Keychain Storage (`expo-secure-store`):**
  - Vault master key, encrypted item blobs, lock canary, profile, and user preferences stay strictly inside hardware-backed Android Keystore / iOS Keychain (`android.allowBackup: false`).
- **Authenticated Encryption (`@noble/ciphers` + `@noble/hashes`):**
  - Each secret is encrypted individually with AES-256-GCM and a fresh 12-byte random IV.
  - App lock passwords and device-transfer backups use PBKDF2-SHA256 with `asyncTick` yielding so the UI thread stays responsive.
- **Portable Encrypted Backups (`zerokeep-backup-v1`):**
  - Password-protected JSON backup export/import lets users move vaults across devices without any server.

---

## 2. Brand Identity & Color System (Web Social Studio)
Aligned with Web Social Studio across adaptive **Dark Obsidian** and **Light Porcelain** themes (`src/theme/wss-theme.ts`):

- **Dark Obsidian:** `#07060D` background, `rgba(15, 12, 26, 0.90)` elevated sheets, `rgba(22, 18, 38, 0.80)` cards, `rgba(167, 139, 250, 0.20)` borders.
- **Light Porcelain:** `#F3EFFC` background, `rgba(255, 255, 255, 0.88)` elevated sheets, `rgba(255, 255, 255, 0.82)` cards, `rgba(109, 40, 217, 0.18)` borders.
- **Studio Color Grading:** `#7C3AED` / `#A78BFA` violet primary accents balanced with `#38BDF8` cool cyan highlights and `#4C1D95` deep plum gradient stops.
- **Semantic Feedback:** `#22C55E` success/verified, `#F59E0B` warning, `#EF4444` destructive/error.
- **Optical Typography:** Tight negative tracking (`-0.3` to `-0.8`) on headings, neutral tracking on body, `+0.8` to `+1.0` tracking on small uppercase section labels, and `>= 16px` input font size.

---

## 3. Target Folder Structure (`mobile-app/`)
```text
mobile-app/
├── assets/                          # App icon, adaptive icon, splash, logo, wordmark
├── src/
│   ├── theme/
│   │   └── wss-theme.ts             # Dark/Light palettes, radii, WssThemeProvider, useThemedStyles
│   ├── components/
│   │   ├── AnimatedBackdrop.tsx     # 4 GPU-composited animated themes (Aurora, Constellation, Prism, Minimal Grid)
│   │   ├── AnimatedWssLogo.tsx      # Clean single breathing gradient halo behind emblem (no noisy rings)
│   │   ├── Motion.tsx               # EASE_OUT/EASE_IN_OUT/EASE_SHEET, springs, worklets, layout-safe PressableScale
│   │   ├── QrScannerModal.tsx       # Offline expo-camera QR scanner for 2FA otpauth:// setup codes
│   │   ├── QuickCopyDock.tsx        # Reanimated 4 pinned quick-copy dock
│   │   ├── SecretCard.tsx           # Virtualized-safe card with selection checkbox & live 2FA copy
│   │   ├── TransferBackupModals.tsx # Smooth VaultModal-based export/import flow with busy feedback
│   │   ├── VaultLoadingScreen.tsx   # Branded boot splash & full-screen crypto progress overlay
│   │   ├── VaultModal.tsx           # Root-overlay spring modal with Android BackHandler support
│   │   └── VaultUI.tsx              # PrimaryGradientButton, SecondaryButton, IconButton, SegmentedControl, VaultTextField, PasswordStrengthBar, VaultSwitchRow
│   ├── navigation/
│   │   └── BottomTabBar.tsx         # 5-tab bar (Vault, 2FA, Generate, Health, Settings) with sliding pill
│   ├── screens/
│   │   ├── AuthScreen.tsx           # 4-page scrollable onboarding (Hero -> Checks -> Open-Source Proof -> Lock Setup, name optional)
│   │   ├── AuthenticatorScreen.tsx  # Google-Authenticator-style live 6-digit TOTP codes & 30s countdowns
│   │   ├── PinUnlockScreen.tsx      # Clear lock-type banner (Phone Fingerprint/Screen Lock vs Custom App Password)
│   │   ├── VaultHomeScreen.tsx      # Clean search-first vault, branching Sections/Subsections, rotating '+' FAB speed-dial
│   │   ├── AddSecretSheet.tsx       # Drag-to-dismiss sheet with Account Tags, Section picker, & multi-field templates
│   │   ├── SecretDetailScreen.tsx   # Swipe-back detail panel, live TOTP, linked fields, history timeline
│   │   ├── GeneratorScreen.tsx      # Offline CSPRNG password & passphrase generator with tactile feedback
│   │   ├── SecurityScreen.tsx       # Offline vault health audit (strength, common dictionary, reuse)
│   │   └── SettingsScreen.tsx       # Nested sub-screens (App Lock, Backup, Appearance, Open-Source Proof & About)
│   └── lib/
│       ├── app-info.ts              # Public GitHub repo (ZeroKeep), creator (Kunal Bhadana), portfolio (kunalbhadana.me)
│       ├── mobile-vault-crypto.ts   # PBKDF2-SHA256 (asyncTick yielding) + AES-256-GCM + CSPRNG helpers
│       ├── mobile-vault-storage.ts  # SecureStore persistence with in-memory unlocked session cache
│       ├── backup-transfer.ts       # Encrypted zerokeep-backup-v1 export & import
│       ├── totp.ts                  # Offline RFC 6238 TOTP generator
│       ├── vault-health.ts          # Offline strength, reuse, and k-anonymity check helpers
│       └── vault-settings.ts        # Persistent appearance, auto-lock, and clipboard preferences
├── App.tsx                          # Root GestureHandlerRootView, boot/crypto loading overlays, overlay host
├── index.ts                         # Expo root registration
└── app.json                         # Dark/adaptive Expo configuration, Face ID prompt, Android allowBackup=false
```

---

## 4. Core Fixes & UX Guarantees

### A. Progressive Scrollable Onboarding, Open-Source Proof & Startup Lock Prompts
1. **4-Page Scrollable Onboarding (`AuthScreen.tsx`):**
   - **Page 1 (Clean Hero):** Shows only the ZeroKeep logo with a single refined breathing gradient halo, `zerokeep` wordmark, `SECURE WALLET & VAULT` subtitle, and a gentle scroll/Continue cue without overwhelming the user.
   - **Page 2 (What ZeroKeep Protects & Checks):** Explains encrypted logins, offline TOTP, cards/wallets/notes, offline security health checks, and encrypted device backup.
   - **Page 3 (Open-Source Proof & Creator):** Links to the public **ZeroKeep** GitHub repository (`https://github.com/Kunal-5020/wss-password-vault`) as verifiable proof that zero data leaves the phone, and credits **Kunal Bhadana** (`https://kunalbhadana.me`). (Also surfaced in `SettingsScreen.tsx`.)
   - **Page 4 (Personalize & Startup Lock):** Collects display name and clearly explains what ZeroKeep asks at startup (`Custom App Password / PIN`, `Phone Fingerprint / Face ID / Screen Lock`, or `No Lock`).
2. **Capability Detection on Boot:** Inspects `LocalAuthentication.hasHardwareAsync()`, `isEnrolledAsync()`, `supportedAuthenticationTypesAsync()`, and `getEnrolledLevelAsync()` in parallel so labels dynamically reflect the user's actual device security.
3. **Clear Lock-Type Prompt on `PinUnlockScreen`:**
   - Displays a visible **Lock Method Badge** (`ASKING FOR: PHONE ...`, `ASKING FOR: APP PASSWORD OR ...`, or `ASKING FOR: CUSTOM APP PASSWORD / PIN`) so the user always knows whether to enter their custom ZeroKeep password or use their phone's biometric/screen lock.
4. **Biometric / Password Non-Clash (`App.tsx`):** Tracks `biometricAuthInProgressRef` and `wentToBackgroundRef` so transient `AppState` `inactive`/`active` transitions from the OS biometric sheet or Share dialog never re-lock the app or re-ask for the password right after unlocking.
5. **Progressive Creation, Multi-Select Grouping & Google-Authenticator 2FA:**
   - **Core-first `AddSecretSheet.tsx`:** Create mode asks only essentials first (Login ID + Password w/ 1-tap Generate + optional smart Title; Card Number + Expiry + 3-digit CVV + optional Card Name; 2FA Camera QR Scan + Setup Key + App Name), keeping **Notes**, Section, Account Tag, and Extra Linked Fields inside collapsible **More Options** / Edit.
   - **Universal Keyboard Handling (`react-native-keyboard-controller`):** Root `<KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>` plus `KeyboardAvoidingView` (`behavior="padding"`) and `KeyboardAwareScrollView` keep the search/bottom bar, `AddSecretSheet`, `VaultModal`, `AuthScreen`, and `PinUnlockScreen` aligned above the keyboard frame-by-frame across both `adjustResize` devices (Oppo F17) and edge-to-edge Android 14/15 devices (Realme GT 6T).
   - **Multi-Select Connect / Move to Section (`VaultHomeScreen.tsx`):** Long-pressing any card or tapping Select lets users pick multiple standalone entries (e.g. Login + Card + Note) and move/connect them together into an existing or newly created Section/Subsection.
   - **Dedicated `AuthenticatorScreen` (`2FA` tab):** Live 6-digit TOTP codes, 30s countdowns, and `expo-camera` QR scanning (`parseOtpAuthUri`).
   - **Rotating `+` FAB Speed-Dial:** Rotates `+` `45deg` (`×`) for Quick Add Secret, New 2FA / Scan QR, or New Section / Subsection.
6. **Nested Settings (`SettingsScreen.tsx`):**
   - Clean 4-row hub (`App Lock & Security`, `Backup & Phone Transfer`, `Appearance & Motion`, `Open-Source Proof & About`) with dedicated sub-screens and full-width lock selection cards.

### B. Reliable Button & Overlay Architecture
1. **Layout-Safe `PressableScale`:** Outer `<Pressable>` owns layout positioning (`flex`, `position`, `top/right/bottom/left`, `width`, `alignSelf`, `margin*`), while the inner `<Animated.View>` handles only `transform: [{ scale }]` and visual styling. Eliminates broken hit boxes on the FAB (`+`) and `flex: 1` action rows.
2. **Unified Button Primitives (`VaultUI.tsx`):** `PrimaryGradientButton`, `SecondaryButton`, and `IconButton` enforce `>= 44dp` touch targets, `pressRetentionOffset={20}`, `hitSlop`, immediate `120ms` `scale(0.97)` feedback, `loading` spinners, and `disabled` guards.
3. **Zero Nested Pressables (`SecretCard.tsx`):** Card open tap and 1-tap copy button are siblings inside a container `View`, preventing swallowed or double-fired presses.
4. **Root Overlay Host (No Native `<Modal>` Stacking Collisions):** `SecretDetailScreen`, `AddSecretSheet`, `TransferBackupModals`, and `VaultModal` render inside the single root `GestureHandlerRootView` with Reanimated backdrop/panel animations and Android `BackHandler` integration. Transitioning from Detail -> Edit works instantaneously with zero stuck modals.
5. **Non-Conflicting Gestures:** `SecretDetailScreen` horizontal swipe-back uses `activeOffsetX([24, 9999])` with `failOffsetY([-12, 12])` so vertical scrolling and button taps never compete with swipe-back.

### C. Performance, Loading Screens & Reanimated 4 Motion
1. **Pre-Crypto Frame Yield & `asyncTick`:** Heavy PBKDF2 operations yield a UI frame before starting and pass `asyncTick: 4` so spinners and loading overlays paint immediately and UI-thread animations never stutter.
2. **In-Memory Session Cache & Parallel Boot:** `App.tsx` loads settings, profile, and biometric capabilities concurrently via `Promise.all`; `mobile-vault-storage.ts` caches unlocked profile/master key in memory (cleared strictly on lock/reset) and yields periodically when decrypting large vaults.
3. **Branded Loading Screen & Busy Overlay (`VaultLoadingScreen.tsx`):** Smooth Reanimated boot screen and contextual progress overlay (`"Unlocking vault..."`, `"Setting up your lock..."`, `"Encrypting backup..."`, `"Importing secrets..."`) during slow operations.
4. **100% Reanimated 4 Motion (`useReducedMotion` + `ReduceMotion.System`):**
   - `QuickCopyDock` migrated from core `Animated` to Reanimated `FadeInDown` / `FadeOutUp`.
   - `BottomTabBar` uses an `onLayout`-measured sliding active indicator pill (`EASE_IN_OUT`, `220ms`).
   - `AuthScreen` uses responsive `useWindowDimensions()` and smooth height-adaptive step transitions.
   - `AnimatedWssLogo` disables orbital rotation loops whenever `showOrbit={false}` to save GPU/UI-thread work.

---

## 5. 10-Persona UX & Security Audit Summary

| Persona | Primary Flow | Issues Found & Resolved |
| --- | --- | --- |
| **Kunal** (Low-effort, forgetful) | Fast save + later group items | Reduced create form to 2–3 fields with auto-title + 1-tap password generator; added Multi-Select **Move to Section**. |
| **Riya** (Security & 2FA engineer) | QR 2FA setup & GitHub proof | Added `expo-camera` QR scanner (`QrScannerModal`), `parseOtpAuthUri()`, and removed Notes/Extra Fields clutter from 2FA. |
| **Aarav** (Bank/multi-account power user) | SBI bundle & multiple LinkedIn/Google | Kept `More Options` + Edit for linked fields/tags; fixed multi-select batch move into `Banking › SBI Account`. |
| **Meera** (Non-tech user) | Fingerprint vs App PIN clarity | Full-width lock cards in nested Settings; explicit `ASKING FOR:` badge on `PinUnlockScreen`. |
| **Dev** (Android Back-button user) | Hardware Back navigation | Added `BackHandler` in `VaultHomeScreen` (exit selection -> close FAB -> step up section tree). |
| **Zara** (Phone switcher) | Backup export/import | Preserved sections & custom fields in `zerokeep-backup-v1`; included `accountTag` + `username` in import dedupe fingerprint. |
| **Kabir** (High-speed commuter) | Fast scroll, search & copy | Removed row-level `entering` flicker in `FlatList`; fixed `SecretCard` copy on `AUTHENTICATOR` items to copy live 6-digit OTP. |
| **Priya** (Crypto trader) | Seed phrase storage & health | Simplified `WALLET` create to Seed Phrase + optional Name; prevented false weak-password flags on seed phrases. |
| **Arjun** (Small screen / large text) | 5-tab bar readability | Added `adjustsFontSizeToFit` + `minimumFontScale={0.85}` on `BottomTabBar` labels and compact create forms. |
| **Sneha** (Cautious editor) | Detail -> Edit -> Cancel flows | Root-overlay sheets/modals eliminate `<Modal>` stacking freezes and preserve data on cancel. |

---

## 6. Verification Gate
After changes:
1. `npm run typecheck`
2. `npm run test`
3. `npx expo export --platform android --clear`
4. Check for zero core `Animated` or `PanResponder` usage and zero nested `<Pressable>` elements.
