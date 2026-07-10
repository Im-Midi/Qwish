# Qwish Native iOS Core

This folder starts the native iOS path for Qwish. It contains a Swift Package plus a native Xcode iOS application project, so the core modules can be compiled and smoke-tested before the final simulator/device evidence is produced.

Current scope:

- `QwishAPIClient`: talks to the existing Express backend using JSON and `Authorization: Bearer`.
- `QwishAuthService`: login/register/logout flow for the SwiftUI app, including native registration profile fields (`age`, `grade`, `goal`), plus account deletion and user feedback calls.
- `QwishDiagnosticsService`: posts native diagnostic reports to `/api/client-errors`, carrying the Keychain Bearer token when available so admin logs can correlate reports with the signed-in user.
- `QwishKeychainTokenStore`: stores the native `apiToken.token` in Keychain.
- `QwishGameService`: loads `/api/me`, `/api/pokemon`, `/api/pokedex`, `/api/wild/state`, `/api/learning/path`, `/api/knowledge-ladder/status`, `/api/wrongbook`, `/api/daily`, `/api/dungeons`, `/api/gacha/info`, and `/api/star-shop/products` for native gameplay screens; posts `/api/me/active-pet` so the native warehouse can switch the active pet; calls `/api/wild/encounter`, `/api/wild/catch`, `/api/battle/wild-challenge`, and `/api/battle/wild-retry` for the native wild encounter/capture/PK loop; calls `/api/learning/path/:nodeId/challenge/start` and `/api/learning/path/:nodeId/challenge/answer` for the native learning path loop; calls `/api/knowledge-ladder/next` and `/api/knowledge-ladder/answer` for native Knowledge Ladder quiz flow with the backend fingerprint/answerToken verifier; calls `/api/lesson/start`, `/api/lesson/answer`, and `/api/daily/claim` for native daily training/rewards; calls `/api/wrongbook/retry` and `/api/lesson/answer` for native wrong-book review; calls `/api/dungeons/start` and `/api/lesson/answer` for native learning dungeons; calls `/api/friends`, `/api/users/search`, `/api/friends/requests*`, `/api/friends/:userId/pokemon`, and `/api/private/messages*` for native friends, readonly friend pets, and private messaging; calls `/api/coop/dungeons/sessions*` for native asynchronous co-op dungeon invite/join/start/result/cancel without a WebView.
- `QwishStoreKitService`: defines the Apple product ID catalog, loads StoreKit 2 products, purchases/restores transactions with the server-issued `appAccountToken`, and submits the Apple-signed transaction JWS to `/api/payment/callback/apple-iap`.
- `QwishStoreKitViewModel`: drives the native shop's Apple IAP product loading, restore flow, backend `apple-iap` order creation, and StoreKit purchase buttons for membership, coin packs, star shop sets, and rename cards.
- `StoreKit/QwishStoreKitProductCatalog.json`: launch-required App Store Connect / StoreKit product catalog, including product IDs, Apple product types, backend endpoints, and review file names.
- `StoreKit/QwishLaunchLocalStoreKit.json`: local StoreKit setup manifest with launch Product IDs, prices, backend endpoints, and review file mapping for Xcode StoreKit configuration checks.
- `StoreKit/QwishLaunch.storekit`: Xcode StoreKit Testing configuration for the native app scheme. Attach it in Xcode Run Options before local StoreKit testing; it must stay in sync with the product catalog and local StoreKit manifest.
- Account deletion: `QwishAuthService` exposes delete status, request deletion, and cancel deletion for the App Store 5.1.1(v) in-app deletion flow.
- Legal pages: the native Profile screen opens SwiftUI destinations for privacy policy, user agreement, and minor protection notes; privacy and terms include system `Link` actions to the final same-origin HTTPS pages without embedding a WebView.
- Commerce disclosure: the native Gacha and Shop screens display server-backed rarity odds, Apple IAP price/source notes, membership daily Knowledge Ladder benefits, and minor recharge limits in native SwiftUI sections.
- User feedback: `QwishAuthService` exposes the signed-in user's feedback history and create-feedback endpoint so the native Profile screen can submit launch issues and display admin replies.
- Diagnostics: the native Profile screen can send a signed diagnostic event with `source: "ios-native-profile"` to the existing client-errors pipeline used by launch operations.
- `QwishAnimation`: SwiftUI `TimelineView` + `Canvas` sprite-sheet playback and native review scenes for pet movement, capture, PK battle, and gacha reveal without GIF runtime assets.
- `Sources/QwishAnimation/Resources/CreatureSheets/QwishNativeCreatureSheets.json`: compact metadata for all 438 sprite sheets plus the four PNG sheets bundled for offline launch/review fallback.
- `Animation/QwishAnimationReviewManifest.json`: launch review manifest for movement, capture, PK battle, and gacha native animation evidence.
- `QwishUI`: native SwiftUI app shell skeleton with login, home, warehouse, wild, gacha, shop, and profile screens.
- `QwishNative.xcodeproj`: native iOS application project that uses `Sources/QwishApp/QwishApp.swift` as the SwiftUI app target entry point and links local Swift Package products.
- `Xcode/QwishApp/Assets.xcassets`: native App Store asset catalog wired into the app target, including `AppIcon`, `LaunchBackground`, and `AccentColor`.
- `Xcode/QwishApp/PrivacyInfo.xcprivacy`: bundled privacy manifest aligned with `docs/IOS_APP_PRIVACY_LABELS.json`; it declares account-linked app data, no tracking domains, and no required-reason APIs in the current native source audit.
- `QwishApp` / `QwishAppSupport`: native SwiftUI `@main` app entry source, bundle identity, and launch configuration for the Xcode app target.
- `QwishSessionViewModel`: SwiftUI session state that calls `QwishAuthService` for login, register, `/api/me`, logout, account deletion, and user feedback history/submission; native registration carries age, grade, and learning goal instead of relying on backend defaults.
- `QwishGameDashboardViewModel`: SwiftUI gameplay state for home, warehouse, wild, gacha, and shop loading/error/data views, including native daily training/rewards, native learning path challenges, Knowledge Ladder status/quiz/answer flow, wrong-book review, learning dungeons, co-op dungeon sessions, friends/private messages, native gacha pulls, active-pet switching, pokedex progress, warehouse species details, wild encounter/catch actions, and battle-gated wild challenge/retry state.

Backend contract:

- The native app target must receive `QWISH_API_BASE_URL` from Xcode build settings, scheme environment, or `Info.plist`; `.example` placeholders and non-HTTPS URLs are rejected by `QwishAppLaunchConfiguration` and covered by `QwishAppSmoke`.
- Register/login requests should include `client: "ios"` or `issueApiToken: true`.
- Native register requests should submit `age`, `grade`, and `goal` from the SwiftUI registration profile. The backend remains authoritative for validation, defaults, learning content grade gates, minor protection, and daily task personalization.
- Backend returns `apiToken: { token, tokenType, expiresAt, id }` once.
- Native requests send `Authorization: Bearer <token>`.
- Logout with Bearer revokes the current token.
- Account deletion uses `/api/user/delete-account/status`, `/api/user/delete-account`, and `/api/user/delete-account/cancel`; deletion requests enter a 30 day retention window and can be cancelled before purge.
- User feedback uses `/api/user/feedback/me` and `/api/user/feedback`; the backend remains authoritative for the 2-per-day quota, 500-character limit, HTML sanitization, feedback blacklist, statuses, and admin replies surfaced back to the user.
- Native diagnostics use `/api/client-errors` with `source: "ios-native-profile"` and `userAgent: "QwishNative/iOS SwiftUI"`; the endpoint is CSRF-exempt, rate-limited, keeps the latest 200 reports, and can associate the report with the user when Bearer auth is present.
- Gameplay screens use the same Bearer token store for authenticated routes; public catalogue/shop endpoints stay URLSession-only.
- Native pokedex progress uses `/api/pokedex` with Bearer auth, while the public creature catalogue remains `/api/pokemon`. The backend remains authoritative for seen/caught counts, original creature filtering, and zodiac pets that can only be obtained by fusion or shop/gacha.
- Native daily training uses `/api/daily`, `/api/lesson/start`, `/api/lesson/answer`, and `/api/daily/claim`; the backend remains authoritative for question generation, judging, rewards, daily answer/correct counters, claim eligibility, bag writes, and pet EXP.
- Native learning dungeons use `/api/dungeons`, `/api/dungeons/start`, and `/api/lesson/answer`; the backend remains authoritative for grade-gated subject lists, dungeon difficulty/count/reward config, question fallback, judging, completion rewards, daily counters, bag writes, and pet EXP.
- Native co-op dungeons use `/api/coop/dungeons/sessions`, `/api/coop/dungeons/sessions/:id`, `/join`, `/start`, `/cancel`, and `/results`; the backend remains authoritative for friendship gates, both-player pet requirements, invite TTL, host/partner permissions, status transitions, result caps against dungeon question count, current-user-only reward writes, and partner pet immutability.
- Native learning path uses `/api/learning/path`, `/api/learning/path/:nodeId/challenge/start`, and `/api/learning/path/:nodeId/challenge/answer`; the backend remains authoritative for unlock gates, question generation, judging, rewards, wrong-book redaction, and path progress.
- Native Knowledge Ladder uses `/api/knowledge-ladder/status`, `/api/knowledge-ladder/next`, and `/api/knowledge-ladder/answer`; the backend remains authoritative for open-day gates, membership daily limits, grade-gated coasts, DeepSeek/cache question generation, fingerprint/answerToken verification, exp/equipment/coin rewards, history, and leaderboard counters.
- Native wrong-book review uses `/api/wrongbook`, `/api/wrongbook/retry`, and `/api/lesson/answer`; the backend remains authoritative for selecting the source wrong item, generating same-knowledge review questions, judging answers, writing new wrong-book entries, rewards, daily progress, and pet EXP.
- Native friends and private messages use `/api/friends`, `/api/users/search`, `/api/friends/requests`, `/api/friends/requests/:id/accept`, `/api/friends/requests/:id/reject`, `/api/friends/:userId`, `/api/friends/:userId/pokemon`, `/api/private/messages/:friendUserId`, and `/api/private/messages`; the backend remains authoritative for adult/consent gates, search cooldowns, friendship status, readonly friend pet payloads, private message length checks, and message storage.
- Native warehouse switching posts `{ instanceId }` to `/api/me/active-pet` with Bearer auth, then refreshes the active pet from the returned user payload.
- Native wild capture uses `/api/wild/encounter?regionId=...` and `/api/wild/catch` with `{ encounterId, ball }`; battle-gated encounters use `/api/battle/wild-challenge` with `{ encounterId, petInstanceId }` and `/api/battle/wild-retry` for the daily retry quota. The backend remains authoritative for battle outcome, catch eligibility, catch chance, ball consumption, pokedex updates, and the rule that zodiac `fusionOnly` pets are not catchable in the wild.
- StoreKit 2 product IDs must match `StoreKit/QwishStoreKitProductCatalog.json` and `StoreKit/QwishLaunchLocalStoreKit.json`: `com.qwish.membership.v1`, `com.qwish.membership.v2`, `com.qwish.membership.v3`, `com.qwish.coin_pack.100`, `com.qwish.starshop.set.common`, and `com.qwish.item.rename_card`.
- Xcode local StoreKit Testing should use `StoreKit/QwishLaunch.storekit`, which contains the same six launch Product IDs: three non-renewing membership subscriptions, one consumable coin pack, one non-consumable star shop set, and one consumable rename card.
- StoreKit 2 order creation uses only `paymentProvider: "apple-iap"` on `/api/membership/purchase`, `/api/star-shop/purchase`, `/api/star-shop/buy-coins`, and `/api/star-shop/buy-rename-card`.
- StoreKit 2 verification posts `{ orderId, productId, transactionId, originalTransactionId, signedTransactionInfo }` to `/api/payment/callback/apple-iap`. The backend uses Apple's official App Store Server Library to verify the JWS certificate chain, Bundle ID, environment, product, transaction IDs, revocation state, and the order's `appAccountToken`; sandbox evidence is still required before launch.

Animation resource workflow:

- Run `npm run ios:prepare-animation-assets -- --ids 1,12,25,101 --json` from the repository root to regenerate the all-creature metadata catalog and the four SwiftPM offline/review PNG sheets from `public/assets/creatures/sheets/*.webp`.
- `QwishAnimation` loads metadata and the four offline sheets through `Bundle.module`. For every other valid creature id it derives a same-origin `/assets/creatures/sheets/{id}.webp` URL from the validated production HTTPS base URL, decodes the static WebP sheet with ImageIO, and stores it in a bounded `URLCache` (16 MiB memory / 192 MiB disk). A failed sheet request falls back to that creature's `/assets/creatures/{id}.png`, never to another species.
- `QwishNativeAnimationStageView` exposes movement, capture, PK battle, and gacha scenes. Warehouse, home PK, current wild encounter, and latest gacha result pass their actual creature ids into the same Canvas renderer; stable bundled samples remain available for launch-review capture and offline startup.
- Sprite-sheet drawing snaps the sheet origin/size to device pixels through `displayScale`, disables asynchronous Canvas retention, and uses nearest-neighbor interpolation to avoid adjacent-frame bleed, black-line artifacts, blur, and retained ghosting.
- Keep the iOS animation bundle at 0 GIF. Do not bundle all 128.5 MiB of WebP sheets: the 438-entry metadata catalog is about 190 KiB, while the four audited PNG sheets provide deterministic offline/review coverage and production sheets are fetched on demand.

This is not a WebView wrapper. `QwishApp` starts from SwiftUI `WindowGroup` and renders `QwishRootView`; `QwishNative.xcodeproj` packages that native app target and links `QwishAppSupport` / `QwishUI` through the local Swift Package. Before TestFlight, the project still needs a full Xcode build/simulator/device run, the final production API URL, and App Store Connect sandbox proof for the StoreKit 2 purchase buttons that use the product ids documented in `../docs/ADR-IOS-NATIVE-APP-2026-06-04.md`.

TestFlight and App Store submissions must be built from the native iOS application target in `QwishNative.xcodeproj`. Web-container preview builds can be used only for local QA preview or emergency demos; those builds cannot satisfy native UI, StoreKit, animation, or App Store launch evidence.

Launch readiness:

- Use `npm run ios:gate -- --json` from the repository root to verify the native route and surface missing iOS launch evidence.
- Use `swift run QwishCoreSmoke` to compile-check Bearer auth, gameplay API, and StoreKit 2 callback contracts.
- Use `swift run QwishAnimationSmoke` to compile-check the native sprite-sheet animation layer.
- Use `npm run ios:prepare-animation-assets -- --ids 1,12,25,101 --json` before SwiftPM animation smoke if the native resource catalog needs to be regenerated.
- Use `npm run ios:animation-evidence -- --operator-checklist <file> --json` from the repository root to generate the native animation review checklist from `Animation/QwishAnimationReviewManifest.json`.
- Use `swift run QwishUISmoke` to compile-check the native SwiftUI screen skeleton.
- Use `swift run QwishAppSmoke` to compile-check the SwiftUI `@main` app-entry source and launch configuration.
- Open `QwishNative.xcodeproj` in Xcode 26 or later with the iOS 26 SDK; App Store Connect no longer accepts uploads built with older Xcode versions after April 28, 2026, and Command Line Tools alone cannot produce simulator/device evidence.
- Before archiving TestFlight/App Store builds, set `QWISH_API_BASE_URL` in `Xcode/Config/Release.xcconfig` or the Xcode scheme to the final HTTPS backend URL; leaving it empty shows the native configuration error screen instead of silently calling a placeholder backend.
- The gate remains `no-go` until the Xcode app target runs on simulator/device with real API evidence, StoreKit 2 sandbox purchases, native sprite-sheet animation evidence, and App Store submission assets are all recorded.
- The App Store checklist lives in `../docs/IOS_LAUNCH_CHECKLIST.md`.
