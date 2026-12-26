# WSS Zero-Knowledge Vault — Mobile App UI & Animation Architecture Plan

## 1. Brand Identity & Color System (Web Social Studio)
Aligned with `https://www.websocialstudio.com`:
- **Obsidian Canvas:** `#08060E` (app background), `#111111` (elevated sheets/cards)
- **Glass Surfaces:** `#141022` (card), `#1C1630` (active/focused), `#2B2246` (subtle borders)
- **Electric Violet Accents:** `#8A2BE2` (primary CTA & active pills), `#B667FF` (glow, icons, focus rings), `#5818AD` / `#2D0C5E` (deep violet gradients)
- **Typography:** `#FFFFFF` (headings), `#F4ECFF` (body/lavender tint), `#A79EC0` (secondary), `#736A8E` (placeholders)
- **Semantic Feedback:** `#22C55E` (verified/copied), `#F59E0B` (fair strength), `#EF4444` (destructive/error)

---

## 2. Target Folder Structure (`mobile-app/`)
```text
mobile-app/
├── assets/
│   ├── icon.png                     # 1024x1024 App Store / Play Store icon
│   ├── adaptive-icon.png            # Android adaptive foreground icon
│   └── splash-icon.png              # Branded launch emblem
├── src/
│   ├── theme/
│   │   └── wss-theme.ts             # Design tokens, radii, shadows, typography
│   ├── components/
│   │   ├── AnimatedWssLogo.tsx      # Multi-layer animated SVG shield + orbiting nodes + lock pulse
│   │   ├── VaultUI.tsx              # Gradient CTA, sliding SegmentedControl, VaultTextField, StrengthBar
│   │   ├── SecretCard.tsx           # Animated vault item card (reveal, copy, pin, delete)
│   │   └── QuickCopyDock.tsx        # Floating pinned quick-copy bar with auto-clear timer
│   ├── screens/
│   │   ├── AuthScreen.tsx           # Animated hero, mode switcher, biometric/master-password unlock
│   │   ├── VaultHomeScreen.tsx      # Search, category pills, staggered secret list, sync/lock header
│   │   └── AddSecretSheet.tsx       # Spring-animated bottom sheet + 20-char password generator
│   └── lib/
│       ├── mobile-vault-crypto.ts   # On-device key derivation & AES-GCM encryption
│       └── mobile-vault-storage.ts  # Phone-only SecureStore & Encrypted Cloud sync
├── App.tsx                          # Thin root shell (SafeAreaProvider, Splash intro -> Auth/Vault)
├── index.ts                         # Expo monorepo root registration
└── app.json                         # App icons, splash, dark UI, iOS/Android config
```

---

## 3. Logo & Animation Choreography
1. **Connected Animated Logo (`AnimatedWssLogo.tsx`)**:
   - Vector SVG shield + interlocking keyhole core (`react-native-svg`).
   - Outer orbital ring with 3 glowing lavender nodes rotating smoothly (`Animated.loop`).
   - Subtle breathing glow pulse behind the shield that intensifies on tap or during unlock.
   - Smooth transition from **Locked** state to **Unlocked** state (shield flash + checkmark/unlock confirmation).
2. **Branded Splash Intro (`~1.2s`)**:
   - Launches directly into the centered `AnimatedWssLogo` with radial violet glow, fading smoothly into `AuthScreen`.
3. **Auth / Login Screen Animations**:
   - Hero logo scales and settles into the top header.
   - Staggered fade + slide-up (`translateY`) entrance for the Storage Mode card, email/password inputs, primary gradient CTA, and privacy guarantee footer.
   - Smooth spring-animated error shake/banner if credentials fail.
4. **Vault Home & Sheet Animations**:
   - Staggered card entrance when unlocking or switching categories.
   - Tactile press scale (`0.97`) + haptic feedback (`expo-haptics`) on buttons and secret cards.
   - Animated toast banner for 30s clipboard auto-clear.
   - Spring-animated bottom sheet for creating new encrypted secrets.

---

## 4. Compatibility & Verification Gate
- **100% Expo Go SDK 58 compatible:** Uses `react-native-svg`, `expo-linear-gradient`, `expo-haptics`, `react-native-safe-area-context`, and React Native `Animated` (native driver) — no custom native binaries required.
- **Verification after implementation:** `npm run typecheck`, `npm run test`, and `npx expo export --platform android --clear`.
