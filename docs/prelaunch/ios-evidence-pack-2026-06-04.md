# Qwish iOS Native Evidence Pack

Generated at: 2026-06-04T16:10:49.405Z
Status: NO-GO
Gate report: docs/prelaunch/ios-launch-gate-2026-06-04.json
Evidence pack: docs/prelaunch/ios-evidence-pack-2026-06-04.md

Formal iOS launch must be native. WebView / Capacitor packages are allowed only for temporary QA previews and cannot satisfy this pack.

Summary: 11/15 gates passed, 4 blockers.

## Gate Results

| Gate | Checklist | Status | Evidence | Summary |
|---|---:|---|---|---|
| ios-native-policy | 1, 2, 3 | PASS | docs/ADR-IOS-NATIVE-APP-2026-06-04.md | Accepted ADR and iOS checklist reject the WebView wrapper path. |
| ios-swift-core | 4, 5, 6 | PASS | ios-native/Package.swift | Swift Package core exists with Bearer auth and Keychain token storage. |
| ios-no-webview-wrapper-source | 7 | PASS | ios-native | ios-native source has no WebView wrapper markers. |
| ios-swiftui-source | 8, 10, 11 | PASS | ios-native/Sources/QwishUI/QwishNativeScreens.swift | SwiftUI native screen source exists for the core iOS app shell. |
| ios-swiftui-app-entry-source | 4, 8, 10, 11 | PASS | ios-native/Sources/QwishApp/QwishApp.swift | SwiftUI @main app entry source exists for the native iOS app target. |
| ios-xcode-project-source | 4, 8 | PASS | ios-native/QwishNative.xcodeproj/project.pbxproj | Xcode iOS application project source exists for the native SwiftUI app target. |
| ios-native-session-source | 9, 10, 11 | PASS | ios-native/Sources/QwishUI/QwishSessionViewModel.swift | SwiftUI session source wires login/register/current-user/logout through QwishAuthService. |
| ios-native-game-data-source | 8, 9, 10, 11, 12 | PASS | ios-native/Sources/QwishCore/QwishGameService.swift | SwiftUI native screens have game API service/view-model data flow source. |
| ios-storekit-source | 13, 14, 15, 16 | PASS | ios-native/Sources/QwishCore/QwishStoreKitService.swift | StoreKit 2 product/purchase/restore/backend verification source exists. |
| ios-native-animation-source | 17, 18, 19 | PASS | ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift | Native SwiftUI Canvas sprite-sheet animation source exists and is smoke-tested. |
| ios-account-deletion-source | 21, 24, 25 | PASS | server/routes/routes-account.mjs | In-app account deletion request/cancel source exists for iOS review. |
| ios-native-ui | 8, 9, 10, 11, 12 | BLOCK | docs/prelaunch/ios-native-ui-evidence-2026-06-04.json | SwiftUI native screen evidence is incomplete. |
| ios-storekit | 13, 14, 15, 16 | BLOCK | docs/prelaunch/ios-storekit-evidence-2026-06-04.json | StoreKit 2 sandbox purchase evidence is incomplete. |
| ios-native-animation | 17, 18, 19 | BLOCK | docs/prelaunch/ios-animation-evidence-2026-06-04.json | native animation evidence is incomplete. |
| ios-app-store-assets | 20, 21, 22, 23, 24, 25 | BLOCK | docs/prelaunch/ios-app-store-evidence-2026-06-04.json | App Store submission asset evidence is incomplete. |

## Missing Native Evidence

### ios-native-ui

Checklist: 8, 9, 10, 11, 12
Reason: SwiftUI native screen evidence is incomplete.

Evidence errors:
- missing simulator/device screenshots: login, home, warehouse, wild, gacha, shop, profile

SwiftUI Native UI Evidence:

- Only create this after an Xcode native app, not a WebView shell, has run on simulator or device.
- Screens must be SwiftUI/UIKit screens with real API data flow for the listed core routes.

Evidence file: docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json

```json
{
  "ok": true,
  "noWebViewWrapper": true,
  "screens": {
    "login": true,
    "home": true,
    "warehouse": true,
    "wild": true,
    "gacha": true,
    "shop": true,
    "profile": true
  }
}
```

### ios-storekit

Checklist: 13, 14, 15, 16
Reason: StoreKit 2 sandbox purchase evidence is incomplete.

Evidence errors:
- missing StoreKit product fetch sandbox review file
- missing sandbox purchase review files: membership, coin pack, star shop, rename card
- missing restore purchase sandbox review file
- missing backend Apple IAP verification review file

StoreKit 2 Sandbox Purchase Evidence:

- Only create this after StoreKit 2 product fetch, sandbox purchase, restore, and backend Apple IAP verification pass.
- The product IDs must match the native ADR and App Store Connect configuration.

Evidence file: docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json

```json
{
  "ok": true,
  "storeKit2": true,
  "sandboxPurchase": true,
  "restorePurchase": true,
  "backendVerified": true,
  "productIds": [
    "com.qwish.membership.v1",
    "com.qwish.coin_pack.100",
    "com.qwish.starshop.set.spring",
    "com.qwish.item.rename_card"
  ]
}
```

### ios-native-animation

Checklist: 17, 18, 19
Reason: native animation evidence is incomplete.

Evidence errors:
- missing visual review files: movement, capture, battle, gacha

Native Sprite Sheet Animation Evidence:

- Only create this after movement, capture, battle, and gacha animation reviews pass on iOS.
- The iOS bundle must contain no GIF runtime assets.

Evidence file: docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json

```json
{
  "ok": true,
  "renderer": "SpriteKit",
  "spriteSheet": true,
  "noGifInBundle": true,
  "reviewed": {
    "movement": true,
    "capture": true,
    "battle": true,
    "gacha": true
  }
}
```

### ios-app-store-assets

Checklist: 20, 21, 22, 23, 24, 25
Reason: App Store submission asset evidence is incomplete.

Missing flags:
- reviewNotes

Evidence errors:
- missing --test-account review note
- missing --iap-notes review note
- Review Notes evidence is incomplete

App Store Asset And Compliance Evidence:

- Only create this after App Store assets, privacy labels, review notes, account deletion, and minor protection text are reachable.
- Review notes must include a test account, backend URL, IAP sandbox notes, and core gameplay entry points.

Evidence file: docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json

```json
{
  "ok": true,
  "icon1024": true,
  "launchScreen": true,
  "screenshots": true,
  "privacyLabels": true,
  "reviewNotes": true,
  "accountDeletion": true,
  "minorProtection": true
}
```

## Final iOS Gate Command

```bash
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/ios-launch-gate-YYYY-MM-DD.json \
  --json
```

