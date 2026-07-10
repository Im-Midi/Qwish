import Foundation

public protocol QwishTokenStore {
    func loadToken() throws -> String?
    func saveToken(_ token: String) throws
    func deleteToken() throws
}

public final class QwishAuthService {
    private let apiClient: QwishAPIClient
    private let tokenStore: QwishTokenStore

    public init(apiClient: QwishAPIClient, tokenStore: QwishTokenStore) {
        self.apiClient = apiClient
        self.tokenStore = tokenStore
    }

    @discardableResult
    public func register(_ request: QwishRegisterRequest) async throws -> QwishUser {
        let response = try await apiClient.register(request)
        guard let token = response.apiToken?.token else {
            throw QwishAPIError.missingNativeToken
        }
        try tokenStore.saveToken(token)
        return response.user
    }

    @discardableResult
    public func login(_ request: QwishLoginRequest) async throws -> QwishUser {
        let response = try await apiClient.login(request)
        guard let token = response.apiToken?.token else {
            throw QwishAPIError.missingNativeToken
        }
        try tokenStore.saveToken(token)
        return response.user
    }

    public func currentUser() async throws -> QwishUser? {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            return nil
        }
        return try await apiClient.currentUser(bearerToken: token).user
    }

    public func logout() async throws {
        let token = try tokenStore.loadToken()
        _ = try await apiClient.logout(bearerToken: token)
        try tokenStore.deleteToken()
    }

    public func deleteAccountStatus() async throws -> QwishDeleteAccountStatusResponse? {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            return nil
        }
        return try await apiClient.deleteAccountStatus(bearerToken: token)
    }

    @discardableResult
    public func requestDeleteAccount(reason: String? = nil) async throws -> QwishDeleteAccountResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.requestDeleteAccount(bearerToken: token, reason: reason)
    }

    @discardableResult
    public func cancelDeleteAccount() async throws -> QwishDeleteAccountResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.cancelDeleteAccount(bearerToken: token)
    }

    public func userFeedbacks() async throws -> QwishUserFeedbackListResponse? {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            return nil
        }
        return try await apiClient.userFeedbacks(bearerToken: token)
    }

    @discardableResult
    public func createUserFeedback(content: String) async throws -> QwishUserFeedbackCreateResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.createUserFeedback(bearerToken: token, content: content)
    }
}

public final class QwishInMemoryTokenStore: QwishTokenStore {
    private var token: String?

    public init(token: String? = nil) {
        self.token = token
    }

    public func loadToken() throws -> String? {
        token
    }

    public func saveToken(_ token: String) throws {
        self.token = token
    }

    public func deleteToken() throws {
        token = nil
    }
}
