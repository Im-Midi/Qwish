import Foundation

public final class QwishDiagnosticsService {
    private let apiClient: QwishAPIClient
    private let tokenStore: QwishTokenStore?

    public init(apiClient: QwishAPIClient, tokenStore: QwishTokenStore? = nil) {
        self.apiClient = apiClient
        self.tokenStore = tokenStore
    }

    @discardableResult
    public func reportClientError(
        message: String,
        stack: String? = nil,
        url: String? = nil,
        userAgent: String = "QwishNative/iOS SwiftUI",
        source: String = "ios-native"
    ) async -> Bool {
        let token = (try? tokenStore?.loadToken()) ?? nil
        let request = QwishClientErrorReportRequest(
            message: message,
            stack: stack,
            url: url,
            userAgent: userAgent,
            source: source
        )
        do {
            _ = try await apiClient.reportClientError(request, bearerToken: token)
            return true
        } catch {
            return false
        }
    }
}
