import Foundation
import QwishCore

public enum QwishAppLaunchConfigurationError: Error, Equatable, CustomStringConvertible {
    case missingAPIBaseURL
    case invalidAPIBaseURL(String)
    case insecureAPIBaseURL(String)
    case placeholderAPIBaseURL(String)
    case invalidCaptureTarget(String)

    public var description: String {
        switch self {
        case .missingAPIBaseURL:
            return "QWISH_API_BASE_URL is not configured"
        case .invalidAPIBaseURL(let value):
            return "QWISH_API_BASE_URL is invalid: \(value)"
        case .insecureAPIBaseURL(let value):
            return "QWISH_API_BASE_URL must use HTTPS: \(value)"
        case .placeholderAPIBaseURL(let value):
            return "QWISH_API_BASE_URL still points at a placeholder: \(value)"
        case .invalidCaptureTarget(let value):
            return "QWISH_CAPTURE_TARGET is not a supported native screenshot target: \(value)"
        }
    }
}

public struct QwishAppLaunchConfiguration: Equatable {
    public static let bundleIdentifier = "com.qwish.petparadise"
    public static let displayName = "Qwish"
    public static let apiBaseURLInfoPlistKey = "QWISH_API_BASE_URL"
    public static let apiBaseURLEnvironmentKey = "QWISH_API_BASE_URL"
    public static let captureTargetEnvironmentKey = "QWISH_CAPTURE_TARGET"
    public static let allowedCaptureTargetIDs = [
        "login",
        "home",
        "warehouse",
        "wild",
        "gacha",
        "gacha-single",
        "gacha-ten",
        "shop",
        "shop-membership",
        "shop-coins",
        "shop-starshop",
        "profile"
    ]

    public let bundleIdentifier: String
    public let displayName: String
    public let apiConfiguration: QwishAPIConfiguration
    public let captureTargetID: String?

    public init(
        bundleIdentifier: String = Self.bundleIdentifier,
        displayName: String = Self.displayName,
        apiConfiguration: QwishAPIConfiguration,
        captureTargetID: String? = nil
    ) {
        self.bundleIdentifier = bundleIdentifier
        self.displayName = displayName
        self.apiConfiguration = apiConfiguration
        self.captureTargetID = captureTargetID
    }

    public static func production(baseURL: URL) throws -> QwishAppLaunchConfiguration {
        let validated = try validatedBaseURL(baseURL.absoluteString)
        return QwishAppLaunchConfiguration(apiConfiguration: QwishAPIConfiguration(baseURL: validated))
    }

    public static func production(
        bundle: Bundle = .main,
        environment: [String: String] = ProcessInfo.processInfo.environment
    ) throws -> QwishAppLaunchConfiguration {
        let environmentValue = environment[apiBaseURLEnvironmentKey]
        let bundleValue = bundle.object(forInfoDictionaryKey: apiBaseURLInfoPlistKey) as? String
        let rawValue = environmentValue ?? bundleValue ?? ""
        let baseURL = try validatedBaseURL(rawValue)
        let captureTargetID = try validatedCaptureTargetID(environment[captureTargetEnvironmentKey])
        return QwishAppLaunchConfiguration(
            apiConfiguration: QwishAPIConfiguration(baseURL: baseURL),
            captureTargetID: captureTargetID
        )
    }

    public static func validatedBaseURL(_ rawValue: String) throws -> URL {
        let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw QwishAppLaunchConfigurationError.missingAPIBaseURL
        }
        guard let url = URL(string: trimmed), let host = url.host, !host.isEmpty else {
            throw QwishAppLaunchConfigurationError.invalidAPIBaseURL(trimmed)
        }
        guard url.scheme == "https" else {
            throw QwishAppLaunchConfigurationError.insecureAPIBaseURL(trimmed)
        }
        guard !isPlaceholderBaseURL(trimmed, host: host) else {
            throw QwishAppLaunchConfigurationError.placeholderAPIBaseURL(trimmed)
        }
        return url
    }

    public static func isPlaceholderBaseURL(_ rawValue: String, host: String) -> Bool {
        let loweredRaw = rawValue.lowercased()
        let loweredHost = host.lowercased()
        return loweredRaw.contains("$(")
            || loweredRaw.contains("replace")
            || loweredHost == "example.com"
            || loweredHost.hasSuffix(".example")
            || loweredHost.contains("qwish.example")
    }

    public static func normalizedCaptureTargetID(_ rawValue: String?) -> String? {
        let trimmed = (rawValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    public static func validatedCaptureTargetID(_ rawValue: String?) throws -> String? {
        guard let captureTargetID = normalizedCaptureTargetID(rawValue) else {
            return nil
        }
        guard allowedCaptureTargetIDs.contains(captureTargetID) else {
            throw QwishAppLaunchConfigurationError.invalidCaptureTarget(captureTargetID)
        }
        return captureTargetID
    }
}
