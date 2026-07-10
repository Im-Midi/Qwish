# iOS Native UI Operator Checklist (2026-07-10)

> This checklist is operator guidance only. It is not launch evidence until the screenshots below exist and `npm run ios:native-ui-evidence` returns GO.

## Run Metadata

- Operator: NG
- Device / channel: Pending Xcode 26 iPhone and iPad simulators
- Backend URL: https://qwish.example.com
- Screenshots directory: `docs/prelaunch/ios-native-ui-screenshots-2026-07-10`
- Native project: `ios-native/QwishNative.xcodeproj`

## Required Screenshots

Each screenshot must be a real PNG from the native iOS app target, not a web preview or browser capture. The evidence command rejects empty files, text placeholders, invalid PNG signatures, and tiny cropped images below 320x568.
The screenshots directory must also include `ios-native-ui-launch-readiness.json` confirming the native UI run did not use WebView/browser preview, did not crop or overflow key screens, and visibly includes zodiac, gacha probability, Apple IAP, and minor-payment disclosures.
The readiness file must include `nativeRun` metadata proving all 15 screenshots came from the same native app run, same device/channel, same backend URL, same reviewed native build, and same git commit.
Each compact screenshot must have a `screenReviews.<screen>` entry, and each iPad screenshot must have an `ipadScreenReviews.<screen>` entry in `ios-native-ui-launch-readiness.json` with `reviewed=true`, the reviewed PNG sha256, and a concrete operator note.

### Required iPhone / Compact Screenshots

| Screen | File | Expected path | Review focus | Done |
| --- | --- | --- | --- | --- |
| Login / register | ios-native-ui-login.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-login.png | Show login/register form, native keyboard-safe layout, loading/error state if available. | [ ] |
| Home dashboard | ios-native-ui-home.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-home.png | Show authenticated home data from /api/me and gameplay summary. | [ ] |
| Pet warehouse | ios-native-ui-warehouse.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-warehouse.png | Show owned pets from native data flow, with no blurry or oversized animation preview. | [ ] |
| Wild encounter | ios-native-ui-wild.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-wild.png | Show unified wild encounter entry and capture flow state. | [ ] |
| Gacha | ios-native-ui-gacha.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha.png | Show compact native gacha page with segmented mode control, controls visible, and probability disclosure. | [ ] |
| Gacha single pull | ios-native-ui-gacha-single.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha-single.png | Show native gacha with single-pull selected, current cost, projected balance, and primary summon button visible. | [ ] |
| Gacha ten pull | ios-native-ui-gacha-ten.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha-ten.png | Show native gacha with ten-pull selected, discounted cost, projected balance, and primary summon button visible. | [ ] |
| Shop | ios-native-ui-shop.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop.png | Show compact native shop page with StoreKit-only digital goods and commerce disclosures. | [ ] |
| Shop membership | ios-native-ui-shop-membership.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-membership.png | Show native shop membership segment with V1/V2/V3 membership rows, prices come from the App Store, and backend Apple IAP verification copy visible. | [ ] |
| Shop coins/items | ios-native-ui-shop-coins.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-coins.png | Show native shop coins/items segment with coin pack and rename card Apple IAP rows visible. | [ ] |
| Shop star sets | ios-native-ui-shop-starshop.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-starshop.png | Show native shop star set segment with star shop set list and App Store product price status visible. | [ ] |
| Profile | ios-native-ui-profile.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-profile.png | Show profile, logout, account deletion request/cancel entry points. | [ ] |

### Required iPad Regular Screenshots

| Screen | File | Expected path | Review focus | Done |
| --- | --- | --- | --- | --- |
| iPad home sidebar | ios-native-ui-ipad-home.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-home.png | Show regular-width iPad home with native NavigationSplitView sidebar visible, not a scaled iPhone TabView. | [ ] |
| iPad gacha sidebar | ios-native-ui-ipad-gacha.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-gacha.png | Show regular-width iPad gacha page with sidebar visible, probability disclosure readable, and controls not oversized. | [ ] |
| iPad shop sidebar | ios-native-ui-ipad-shop.png | docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-shop.png | Show regular-width iPad shop page with sidebar visible, Apple IAP disclosure readable, and category controls not cropped. | [ ] |

## Launch Coverage Matrix

Each `ios-native-ui-launch-readiness.json` field must be backed by matching native screenshots and operator notes.

| Field | Type | Required artifact coverage | Evidence note |
| --- | --- | --- | --- |
| nativeSwiftUiConfirmed | check | ios-native-ui-login.png, ios-native-ui-home.png, ios-native-ui-profile.png | Screenshots must come from the native SwiftUI app target launched from Xcode. |
| noWebViewWrapperConfirmed | check | ios-native-ui-login.png, ios-native-ui-home.png | Run must show native controls, NavigationStack/TabView behavior, and no browser chrome or WebView preview. |
| safeAreaAndNavigationConfirmed | check | ios-native-ui-home.png, ios-native-ui-shop.png, ios-native-ui-gacha.png, ios-native-ui-profile.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png | Safe areas, tab navigation, back navigation, and scroll boundaries must remain usable on the selected iPhone. |
| loginSessionFlowConfirmed | check | ios-native-ui-login.png, ios-native-ui-home.png, ios-native-ui-profile.png | Login/register, session restore, logout, and account deletion entry points must be visible and working. |
| apiBackedDataConfirmed | check | ios-native-ui-home.png, ios-native-ui-warehouse.png, ios-native-ui-wild.png | Native screens must show real API-backed user, pet, warehouse, wild, and commerce data. |
| zodiacWildCaptureRuleVisible | check | ios-native-ui-wild.png, ios-native-ui-gacha.png | Wild/gacha copy must say zodiac pets cannot be wild-caught and are fusion or shop/gacha only. |
| gachaProbabilityDisclosureVisible | check | ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png | Gacha page must show probability disclosure backed by launch rarity weights plus single/ten segmented pull states. |
| shopAppleIapDisclosureVisible | check | ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png | Shop page must show Apple IAP/App Store price and backend delivery/verification disclosure across membership, coins/items, and star set segments. |
| minorPaymentLimitVisible | check | ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png | Shop page must show minor payment limit or guardian/payment safety copy. |
| shopGachaControlsVisible | check | ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png, ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png | Shop category controls and gacha single/ten primary controls must not be cropped, hidden, or pushed outside the screen. |
| ipadRegularSidebarConfirmed | check | ios-native-ui-ipad-home.png, ios-native-ui-ipad-gacha.png, ios-native-ui-ipad-shop.png | iPad regular size class must show native NavigationSplitView sidebar layout, not a phone-scaled TabView. |
| screenshotsMatchNativeRun | check | ios-native-ui-login.png, ios-native-ui-home.png, ios-native-ui-warehouse.png, ios-native-ui-wild.png, ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png, ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png, ios-native-ui-profile.png, ios-native-ui-ipad-home.png, ios-native-ui-ipad-gacha.png, ios-native-ui-ipad-shop.png | All 15 PNGs must be from the same native run, same device/channel, and same backend URL. |
| webViewOrBrowserPreview | defect | ios-native-ui-login.png, ios-native-ui-home.png | Must remain false; screenshots cannot show browser chrome, WebView wrapper, or Capacitor shell. |
| croppedOrOverflowingLayout | defect | ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png, ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png, ios-native-ui-profile.png | Must remain false; no clipped buttons, unsafe-area overlap, or horizontal overflow. |
| missingCommerceDisclosure | defect | ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png, ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png | Must remain false; StoreKit, App Store price, probability, and fulfillment copy must be visible. |
| missingZodiacRule | defect | ios-native-ui-wild.png, ios-native-ui-gacha.png | Must remain false; zodiac acquisition rule must be visible in native review flow. |
| brokenImages | defect | ios-native-ui-home.png, ios-native-ui-warehouse.png, ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png, ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png | Must remain false; local creature/item/shop/gacha assets must render without blank placeholders. |
| blurredWarehouseSprite | defect | ios-native-ui-warehouse.png | Must remain false; warehouse animated sprite must not be oversized, blurry, or show frame-edge artifacts. |
| thirdPartyPaymentEntry | defect | ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png | Must remain false; native iOS shop cannot show WeChat, Alipay, wallet deduction, or test-payment entry. |
| ipadPhoneScaledLayout | defect | ios-native-ui-ipad-home.png, ios-native-ui-ipad-gacha.png, ios-native-ui-ipad-shop.png | Must remain false; universal iPad target cannot look like a stretched phone UI with only bottom tabs. |
| deadNavigationOrBackStack | defect | ios-native-ui-home.png, ios-native-ui-profile.png | Must remain false; tabs, back actions, logout, and account deletion navigation must not dead-end. |

## Operator Steps

- [ ] Open `ios-native/QwishNative.xcodeproj` in full Xcode and run the native app target.
- [ ] Confirm `xcodebuild -version` works from Terminal with the full Xcode developer directory, not only Command Line Tools.
- [ ] Confirm `xcodebuild -list -project ios-native/QwishNative.xcodeproj` lists the native app scheme `Qwish`.
- [ ] Confirm the app starts from the SwiftUI `QwishApp` entry and does not use WebView / Capacitor.
- [ ] Use the backend URL above and authenticate with a review-safe test account.
- [ ] Capture the 12 compact screens/states and 3 iPad regular screens as PNGs with the exact filenames listed above.
- [ ] Confirm Tab / NavigationStack, safe areas, loading states, error states, and back navigation behave like a native iOS app.
- [ ] Confirm login/register/logout and `/api/me` work in the native app.
- [ ] Confirm home, warehouse, wild, gacha, shop, and profile load real API-backed data.
- [ ] On the gacha screenshots, confirm the native `概率公示` section is visible and reflects server-backed rarity odds from `/api/gacha/info.rarityWeight`.
- [ ] On `ios-native-ui-gacha-single.png`, select 单抽 and confirm `本次消耗`, `剩余预估`, and the primary summon button are visible.
- [ ] On `ios-native-ui-gacha-ten.png`, select 十连 and confirm discounted cost, projected balance, and the primary summon button are visible.
- [ ] On the gacha screenshots, confirm the 12 zodiac pet rule is visible: zodiac pets are not in the wild capture pool and can only be obtained through fusion or shop/gacha.
- [ ] On `ios-native-ui-shop-membership.png`, select 会员 and confirm V1/V2/V3 membership rows, prices come from the App Store, and backend Apple IAP verification copy are visible.
- [ ] On `ios-native-ui-shop-coins.png`, select 金币道具 and confirm coin pack, rename card, Apple IAP-only payment, and backend Apple signed-transaction verification copy are visible.
- [ ] On `ios-native-ui-shop-starshop.png`, select 套装 and confirm star shop set purchase rows and App Store product price status are visible.
- [ ] On the shop screenshots, confirm the native `价格与发货`, `会员权益`, and `未成年人充值限制` sections are visible where applicable.
- [ ] Confirm the native shop does not show WeChat, Alipay, wallet deduction, or test-payment entry points.
- [ ] Fill `ios-native-ui-launch-readiness.json` after reviewing all 12 screenshots:

```json
{
  "ok": true,
  "reviewer": "<operator>",
  "device": "<iPhone simulator/device>",
  "baseUrl": "<backend URL>",
  "reviewedAt": "2026-07-10T00:48:59.442Z",
  "requiredNativeRunMetadata": [
    "nativeRunSessionId",
    "device",
    "baseUrl",
    "appBuild",
    "appCommit",
    "screenshotSet",
    "startedAt",
    "completedAt",
    "sameNativeRunConfirmed",
    "allScreenshotsFromSameRunConfirmed"
  ],
  "nativeRun": {
    "nativeRunSessionId": "<stable id for this native UI screenshot run>",
    "device": "<iPhone simulator/device>",
    "baseUrl": "<backend URL>",
    "appBuild": "<bundle version/build>",
    "appCommit": "<git commit hash of reviewed native build>",
    "screenshotSet": "docs/prelaunch/ios-native-ui-screenshots-2026-07-10",
    "startedAt": null,
    "completedAt": null,
    "sameNativeRunConfirmed": false,
    "allScreenshotsFromSameRunConfirmed": false
  },
  "screenshots": {
    "login": "ios-native-ui-login.png",
    "home": "ios-native-ui-home.png",
    "warehouse": "ios-native-ui-warehouse.png",
    "wild": "ios-native-ui-wild.png",
    "gacha": "ios-native-ui-gacha.png",
    "gacha-single": "ios-native-ui-gacha-single.png",
    "gacha-ten": "ios-native-ui-gacha-ten.png",
    "shop": "ios-native-ui-shop.png",
    "shop-membership": "ios-native-ui-shop-membership.png",
    "shop-coins": "ios-native-ui-shop-coins.png",
    "shop-starshop": "ios-native-ui-shop-starshop.png",
    "profile": "ios-native-ui-profile.png"
  },
  "ipadScreenshots": {
    "home": "ios-native-ui-ipad-home.png",
    "gacha": "ios-native-ui-ipad-gacha.png",
    "shop": "ios-native-ui-ipad-shop.png"
  },
  "checks": {
    "nativeSwiftUiConfirmed": true,
    "noWebViewWrapperConfirmed": true,
    "safeAreaAndNavigationConfirmed": true,
    "loginSessionFlowConfirmed": true,
    "apiBackedDataConfirmed": true,
    "zodiacWildCaptureRuleVisible": true,
    "gachaProbabilityDisclosureVisible": true,
    "shopAppleIapDisclosureVisible": true,
    "minorPaymentLimitVisible": true,
    "shopGachaControlsVisible": true,
    "ipadRegularSidebarConfirmed": true,
    "screenshotsMatchNativeRun": true
  },
  "defects": {
    "webViewOrBrowserPreview": false,
    "croppedOrOverflowingLayout": false,
    "missingCommerceDisclosure": false,
    "missingZodiacRule": false,
    "brokenImages": false,
    "blurredWarehouseSprite": false,
    "thirdPartyPaymentEntry": false,
    "ipadPhoneScaledLayout": false,
    "deadNavigationOrBackStack": false
  },
  "screenReviews": {
    "login": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show login/register form, native keyboard-safe layout, loading/error state if available."
    },
    "home": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show authenticated home data from /api/me and gameplay summary."
    },
    "warehouse": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show owned pets from native data flow, with no blurry or oversized animation preview."
    },
    "wild": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show unified wild encounter entry and capture flow state."
    },
    "gacha": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show compact native gacha page with segmented mode control, controls visible, and probability disclosure."
    },
    "gacha-single": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show native gacha with single-pull selected, current cost, projected balance, and primary summon button visible."
    },
    "gacha-ten": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show native gacha with ten-pull selected, discounted cost, projected balance, and primary summon button visible."
    },
    "shop": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show compact native shop page with StoreKit-only digital goods and commerce disclosures."
    },
    "shop-membership": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show native shop membership segment with V1/V2/V3 membership rows, prices come from the App Store, and backend Apple IAP verification copy visible."
    },
    "shop-coins": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show native shop coins/items segment with coin pack and rename card Apple IAP rows visible."
    },
    "shop-starshop": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show native shop star set segment with star shop set list and App Store product price status visible."
    },
    "profile": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show profile, logout, account deletion request/cancel entry points."
    }
  },
  "ipadScreenReviews": {
    "home": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show regular-width iPad home with native NavigationSplitView sidebar visible, not a scaled iPhone TabView."
    },
    "gacha": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show regular-width iPad gacha page with sidebar visible, probability disclosure readable, and controls not oversized."
    },
    "shop": {
      "reviewed": true,
      "screenshotSha256": "<sha256 of the reviewed PNG>",
      "operatorNote": "Show regular-width iPad shop page with sidebar visible, Apple IAP disclosure readable, and category controls not cropped."
    }
  }
}
```

- [ ] Run the evidence command below and confirm `ok: true` before marking checklist items 8, 9, 10, 11, and 12 complete.

## Evidence Command

```bash
npm run ios:native-ui-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --base-url "<backend URL>" \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-07-10 \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-2026-07-10.md \
  --report docs/prelaunch/ios-native-ui-evidence-2026-07-10.json \
  --json
```

## Gate Command

```bash
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-2026-07-10.json \
  --json
```
