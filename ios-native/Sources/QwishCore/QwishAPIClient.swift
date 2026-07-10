import Foundation

public enum QwishHTTPMethod: String {
    case get = "GET"
    case post = "POST"
    case delete = "DELETE"
}

public enum QwishAPIError: Error, Equatable, LocalizedError {
    case invalidURL(String)
    case invalidResponse
    case httpStatus(Int, message: String?)
    case missingNativeToken

    public var errorDescription: String? {
        switch self {
        case .invalidURL(let path):
            return "Invalid API path: \(path)"
        case .invalidResponse:
            return "Server returned a non-HTTP response"
        case .httpStatus(let status, let message):
            return message ?? "HTTP \(status)"
        case .missingNativeToken:
            return "Login/register response did not include apiToken"
        }
    }
}

public final class QwishAPIClient {
    private let configuration: QwishAPIConfiguration
    private let session: URLSession
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    public init(
        configuration: QwishAPIConfiguration,
        session: URLSession = .shared,
        encoder: JSONEncoder = JSONEncoder(),
        decoder: JSONDecoder = JSONDecoder()
    ) {
        self.configuration = configuration
        self.session = session
        self.encoder = encoder
        self.decoder = decoder
    }

    public func register(_ request: QwishRegisterRequest) async throws -> QwishAuthResponse {
        try await send(path: "/api/register", method: .post, body: request)
    }

    public func login(_ request: QwishLoginRequest) async throws -> QwishAuthResponse {
        try await send(path: "/api/login", method: .post, body: request)
    }

    public func currentUser(bearerToken: String) async throws -> QwishMeResponse {
        try await send(path: "/api/me", method: .get, bearerToken: bearerToken, body: EmptyBody?.none)
    }

    @discardableResult
    public func logout(bearerToken: String?) async throws -> QwishLogoutResponse {
        try await send(path: "/api/logout", method: .post, bearerToken: bearerToken, body: EmptyBody())
    }

    public func deleteAccountStatus(bearerToken: String) async throws -> QwishDeleteAccountStatusResponse {
        try await send(path: "/api/user/delete-account/status", method: .get, bearerToken: bearerToken, body: EmptyBody?.none)
    }

    @discardableResult
    public func requestDeleteAccount(bearerToken: String, reason: String? = nil) async throws -> QwishDeleteAccountResponse {
        try await send(
            path: "/api/user/delete-account",
            method: .post,
            bearerToken: bearerToken,
            body: QwishDeleteAccountRequest(reason: reason)
        )
    }

    @discardableResult
    public func cancelDeleteAccount(bearerToken: String) async throws -> QwishDeleteAccountResponse {
        try await send(path: "/api/user/delete-account/cancel", method: .post, bearerToken: bearerToken, body: EmptyBody())
    }

    public func userFeedbacks(bearerToken: String) async throws -> QwishUserFeedbackListResponse {
        try await send(path: "/api/user/feedback/me", method: .get, bearerToken: bearerToken, body: EmptyBody?.none)
    }

    @discardableResult
    public func createUserFeedback(bearerToken: String, content: String) async throws -> QwishUserFeedbackCreateResponse {
        try await send(
            path: "/api/user/feedback",
            method: .post,
            bearerToken: bearerToken,
            body: QwishUserFeedbackRequest(content: content)
        )
    }

    @discardableResult
    public func reportClientError(
        _ request: QwishClientErrorReportRequest,
        bearerToken: String? = nil
    ) async throws -> QwishClientErrorReportResponse {
        try await send(path: "/api/client-errors", method: .post, bearerToken: bearerToken, body: request)
    }

    public func send<Response: Decodable, Body: Encodable>(
        path: String,
        method: QwishHTTPMethod,
        bearerToken: String? = nil,
        body: Body?
    ) async throws -> Response {
        guard let url = URL(string: path, relativeTo: configuration.baseURL) else {
            throw QwishAPIError.invalidURL(path)
        }
        var request = URLRequest(url: url, timeoutInterval: configuration.timeout)
        request.httpMethod = method.rawValue
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let bearerToken, !bearerToken.isEmpty {
            request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try encoder.encode(body)
        }

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw QwishAPIError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            let envelope = try? decoder.decode(QwishErrorEnvelope.self, from: data)
            throw QwishAPIError.httpStatus(http.statusCode, message: envelope?.error ?? envelope?.message ?? envelope?.code)
        }
        return try decoder.decode(Response.self, from: data)
    }
}

public struct EmptyBody: Encodable {
    public init() {}
}
