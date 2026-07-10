import Foundation
import QwishAppSupport
import QwishUI

enum QwishAppSmokeError: Error, CustomStringConvertible {
    case failed(String)

    var description: String {
        switch self {
        case .failed(let message): return message
        }
    }
}

@main
struct QwishAppSmoke {
    static func main() throws {
        try expect(QwishAppLaunchConfiguration.bundleIdentifier == "com.qwish.petparadise", "bundle identifier")
        try expect(QwishAppLaunchConfiguration.displayName == "Qwish", "display name")
        try expect(QwishAppLaunchConfiguration.apiBaseURLInfoPlistKey == "QWISH_API_BASE_URL", "info plist key")
        try expect(QwishAppLaunchConfiguration.apiBaseURLEnvironmentKey == "QWISH_API_BASE_URL", "environment key")
        try expect(QwishAppLaunchConfiguration.captureTargetEnvironmentKey == "QWISH_CAPTURE_TARGET", "capture target environment key")
        let configured = try tryProduction(environment: ["QWISH_API_BASE_URL": "https://metal-ways-hunt.loca.lt"])
        try expect(configured.apiConfiguration.baseURL.host == "metal-ways-hunt.loca.lt", "configured production base url")
        let captureConfigured = try tryProduction(environment: [
            "QWISH_API_BASE_URL": "https://metal-ways-hunt.loca.lt",
            "QWISH_CAPTURE_TARGET": "shop-coins"
        ])
        try expect(captureConfigured.captureTargetID == "shop-coins", "configured capture target id")
        try expect(QwishAppLaunchConfiguration.normalizedCaptureTargetID("  gacha-ten  ") == "gacha-ten", "capture target id trimming")
        try expect(QwishAppLaunchConfiguration.normalizedCaptureTargetID("   ") == nil, "empty capture target id ignored")
        try expect(QwishAppLaunchConfiguration.allowedCaptureTargetIDs.count == 12, "allowed capture target ids")
        let validatedCaptureTargetID = try QwishAppLaunchConfiguration.validatedCaptureTargetID("  shop-starshop  ")
        try expect(validatedCaptureTargetID == "shop-starshop", "validated capture target id")
        try expect(throwsLaunchError(environment: [:]), "missing base url is rejected")
        try expect(throwsLaunchError(environment: ["QWISH_API_BASE_URL": "https://api.qwish.example"]), "placeholder base url is rejected")
        try expect(throwsLaunchError(environment: ["QWISH_API_BASE_URL": "http://metal-ways-hunt.loca.lt"]), "insecure base url is rejected")
        try expect(throwsLaunchError(environment: [
            "QWISH_API_BASE_URL": "https://metal-ways-hunt.loca.lt",
            "QWISH_CAPTURE_TARGET": "gacha-eleven"
        ]), "invalid capture target is rejected")
        try expect(QwishNativeScreenRegistry.hasRequiredScreens(), "required native screens")
        try expect(QwishNativeCaptureTargetRegistry.hasRequiredTargets(), "required capture targets")

        if #available(iOS 16.0, macOS 13.0, *) {
            let config = try QwishAppLaunchConfiguration.production(baseURL: URL(string: "https://metal-ways-hunt.loca.lt")!)
            _ = QwishRootView(apiConfiguration: config.apiConfiguration)
            _ = QwishRootView(apiConfiguration: config.apiConfiguration, captureTargetID: "gacha-ten")
        }

        print("QwishAppSmoke passed")
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        if !condition() { throw QwishAppSmokeError.failed(message) }
    }

    private static func tryProduction(environment: [String: String]) throws -> QwishAppLaunchConfiguration {
        try QwishAppLaunchConfiguration.production(bundle: .main, environment: environment)
    }

    private static func throwsLaunchError(environment: [String: String]) -> Bool {
        do {
            _ = try QwishAppLaunchConfiguration.production(bundle: .main, environment: environment)
            return false
        } catch {
            return true
        }
    }
}
