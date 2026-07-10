import Foundation

#if canImport(StoreKit)
import StoreKit
#endif

public enum QwishIAPProductID {
    public static let membershipV1 = "com.qwish.membership.v1"
    public static let membershipV2 = "com.qwish.membership.v2"
    public static let membershipV3 = "com.qwish.membership.v3"
    public static let renameCard = "com.qwish.item.rename_card"

    public static func coinPack(_ quantity: Int) -> String {
        "com.qwish.coin_pack.\(quantity)"
    }

    public static func starShopSet(_ suffix: String) -> String {
        "com.qwish.starshop.set.\(suffix)"
    }

    public static let requiredLaunchProductIDs = [
        membershipV1,
        membershipV2,
        membershipV3,
        coinPack(100),
        starShopSet("common"),
        renameCard,
    ]
}

public struct QwishAppleIAPVerificationRequest: Encodable, Equatable {
    public var orderId: String?
    public var productId: String
    public var transactionId: String
    public var originalTransactionId: String
    public var signedTransactionInfo: String

    public init(
        orderId: String? = nil,
        productId: String,
        transactionId: String,
        originalTransactionId: String,
        signedTransactionInfo: String
    ) {
        self.orderId = orderId
        self.productId = productId
        self.transactionId = transactionId
        self.originalTransactionId = originalTransactionId
        self.signedTransactionInfo = signedTransactionInfo
    }
}

public struct QwishAppleIAPVerificationResponse: Codable, Equatable {
    public let ok: Bool
    public let orderId: String?
    public let transactionId: String?
    public let productId: String?
    public let provider: String?
    public let error: String?
}

public enum QwishAppleIAPOrderKind: Equatable {
    case membership(tier: String, months: Int)
    case coinPack(quantity: Int)
    case starShopSet(setId: String)
    case renameCard

    public var productID: String {
        switch self {
        case .membership(let tier, _):
            switch tier.lowercased() {
            case "v1": return QwishIAPProductID.membershipV1
            case "v2": return QwishIAPProductID.membershipV2
            case "v3": return QwishIAPProductID.membershipV3
            default: return "com.qwish.membership.\(tier.lowercased())"
            }
        case .coinPack(let quantity):
            return QwishIAPProductID.coinPack(quantity)
        case .starShopSet(let setId):
            let suffix = setId
                .lowercased()
                .replacingOccurrences(of: "^star-shop-", with: "", options: .regularExpression)
                .replacingOccurrences(of: "[^a-z0-9]+", with: ".", options: .regularExpression)
                .trimmingCharacters(in: CharacterSet(charactersIn: "."))
            return QwishIAPProductID.starShopSet(suffix)
        case .renameCard:
            return QwishIAPProductID.renameCard
        }
    }
}

public struct QwishAppleIAPOrder: Codable, Equatable, Identifiable {
    public var id: String
    public var status: String?
    public var amount: Double?
    public var currency: String?
    public var paymentProvider: String?
    public var appleAppAccountToken: String?
    public var createdAt: String?

    public init(
        id: String,
        status: String? = nil,
        amount: Double? = nil,
        currency: String? = nil,
        paymentProvider: String? = nil,
        appleAppAccountToken: String? = nil,
        createdAt: String? = nil
    ) {
        self.id = id
        self.status = status
        self.amount = amount
        self.currency = currency
        self.paymentProvider = paymentProvider
        self.appleAppAccountToken = appleAppAccountToken
        self.createdAt = createdAt
    }

    public func withPaymentProvider(_ provider: String?) -> QwishAppleIAPOrder {
        var copy = self
        if copy.paymentProvider == nil {
            copy.paymentProvider = provider
        }
        return copy
    }
}

public struct QwishAppleIAPOrderResponse: Codable, Equatable {
    public let ok: Bool
    public let order: QwishAppleIAPOrder
    public let paymentProvider: String?
    public let message: String?
}

private struct QwishMembershipPurchaseRequest: Encodable, Equatable {
    var tier: String
    var months: Int
    var paymentProvider: String = "apple-iap"
}

private struct QwishStarShopPurchaseRequest: Encodable, Equatable {
    var setId: String
    var paymentProvider: String = "apple-iap"
}

private struct QwishCoinPackPurchaseRequest: Encodable, Equatable {
    var qty: Int
    var paymentProvider: String = "apple-iap"
}

private struct QwishAppleIAPPaymentProviderRequest: Encodable, Equatable {
    var paymentProvider: String = "apple-iap"
}

public extension QwishAPIClient {
    func createMembershipAppleIAPOrder(
        tier: String,
        months: Int = 1,
        bearerToken: String
    ) async throws -> QwishAppleIAPOrderResponse {
        try await send(
            path: "/api/membership/purchase",
            method: .post,
            bearerToken: bearerToken,
            body: QwishMembershipPurchaseRequest(tier: tier, months: months)
        )
    }

    func createStarShopSetAppleIAPOrder(
        setId: String,
        bearerToken: String
    ) async throws -> QwishAppleIAPOrderResponse {
        try await send(
            path: "/api/star-shop/purchase",
            method: .post,
            bearerToken: bearerToken,
            body: QwishStarShopPurchaseRequest(setId: setId)
        )
    }

    func createRenameCardAppleIAPOrder(bearerToken: String) async throws -> QwishAppleIAPOrderResponse {
        try await send(
            path: "/api/star-shop/buy-rename-card",
            method: .post,
            bearerToken: bearerToken,
            body: QwishAppleIAPPaymentProviderRequest()
        )
    }

    func createCoinPackAppleIAPOrder(
        quantity: Int,
        bearerToken: String
    ) async throws -> QwishAppleIAPOrderResponse {
        try await send(
            path: "/api/star-shop/buy-coins",
            method: .post,
            bearerToken: bearerToken,
            body: QwishCoinPackPurchaseRequest(qty: quantity)
        )
    }

    func verifyAppleIAP(
        orderId: String? = nil,
        productId: String,
        transactionId: String,
        originalTransactionId: String,
        signedTransactionInfo: String,
        bearerToken: String? = nil
    ) async throws -> QwishAppleIAPVerificationResponse {
        try await send(
            path: "/api/payment/callback/apple-iap",
            method: .post,
            bearerToken: bearerToken,
            body: QwishAppleIAPVerificationRequest(
                orderId: orderId,
                productId: productId,
                transactionId: transactionId,
                originalTransactionId: originalTransactionId,
                signedTransactionInfo: signedTransactionInfo
            )
        )
    }
}

public enum QwishStoreKitError: Error, Equatable, LocalizedError {
    case storeKitUnavailable
    case unverifiedTransaction
    case invalidAppAccountToken
    case backendVerificationUnavailable

    public var errorDescription: String? {
        switch self {
        case .storeKitUnavailable:
            return "StoreKit 2 is not available on this platform"
        case .unverifiedTransaction:
            return "StoreKit returned an unverified transaction"
        case .invalidAppAccountToken:
            return "Apple IAP order is missing a valid app account token"
        case .backendVerificationUnavailable:
            return "The backend did not confirm the Apple transaction"
        }
    }
}

#if canImport(StoreKit)
@available(iOS 15.0, macOS 12.0, *)
public struct QwishStoreKitVerifiedTransaction: Equatable {
    public let productID: String
    public let transactionID: String
    public let originalTransactionID: String
    public let signedTransactionInfo: String

    public init(transaction: Transaction, signedTransactionInfo: String) {
        self.productID = transaction.productID
        self.transactionID = String(transaction.id)
        self.originalTransactionID = String(transaction.originalID)
        self.signedTransactionInfo = signedTransactionInfo
    }
}

@available(iOS 15.0, macOS 12.0, *)
public enum QwishStoreKitPurchaseOutcome: Equatable {
    case verified(QwishStoreKitVerifiedTransaction, backend: QwishAppleIAPVerificationResponse?)
    case pending
    case userCancelled
}

@available(iOS 15.0, macOS 12.0, *)
public final class QwishStoreKitService {
    private let apiClient: QwishAPIClient?
    private let tokenStore: QwishTokenStore?

    public init(
        apiClient: QwishAPIClient? = nil,
        tokenStore: QwishTokenStore? = nil
    ) {
        self.apiClient = apiClient
        self.tokenStore = tokenStore
    }

    public func products(productIDs: [String] = QwishIAPProductID.requiredLaunchProductIDs) async throws -> [Product] {
        try await Product.products(for: productIDs)
    }

    public func createAppleIAPOrder(for kind: QwishAppleIAPOrderKind) async throws -> QwishAppleIAPOrder {
        guard let apiClient, let tokenStore else {
            throw QwishAPIError.missingNativeToken
        }
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }

        let response: QwishAppleIAPOrderResponse
        switch kind {
        case .membership(let tier, let months):
            response = try await apiClient.createMembershipAppleIAPOrder(tier: tier, months: months, bearerToken: token)
        case .coinPack(let quantity):
            response = try await apiClient.createCoinPackAppleIAPOrder(quantity: quantity, bearerToken: token)
        case .starShopSet(let setId):
            response = try await apiClient.createStarShopSetAppleIAPOrder(setId: setId, bearerToken: token)
        case .renameCard:
            response = try await apiClient.createRenameCardAppleIAPOrder(bearerToken: token)
        }
        return response.order.withPaymentProvider(response.paymentProvider)
    }

    public func purchase(_ product: Product, for kind: QwishAppleIAPOrderKind) async throws -> QwishStoreKitPurchaseOutcome {
        let order = try await createAppleIAPOrder(for: kind)
        guard let tokenString = order.appleAppAccountToken,
              let appAccountToken = UUID(uuidString: tokenString) else {
            throw QwishStoreKitError.invalidAppAccountToken
        }
        return try await purchaseAndVerify(product, orderId: order.id, appAccountToken: appAccountToken)
    }

    public func purchaseAndVerify(
        _ product: Product,
        orderId: String,
        appAccountToken: UUID
    ) async throws -> QwishStoreKitPurchaseOutcome {
        let result = try await product.purchase(options: [.appAccountToken(appAccountToken)])
        switch result {
        case .success(let verification):
            let transaction = try checkVerified(verification)
            let verified = QwishStoreKitVerifiedTransaction(
                transaction: transaction,
                signedTransactionInfo: verification.jwsRepresentation
            )
            guard let backend = try await verifyWithBackend(orderId: orderId, transaction: verified), backend.ok else {
                throw QwishStoreKitError.backendVerificationUnavailable
            }
            await transaction.finish()
            return .verified(verified, backend: backend)
        case .pending:
            return .pending
        case .userCancelled:
            return .userCancelled
        @unknown default:
            return .pending
        }
    }

    public func verifiedCurrentEntitlements() async throws -> [QwishStoreKitVerifiedTransaction] {
        var transactions: [QwishStoreKitVerifiedTransaction] = []
        for await result in Transaction.currentEntitlements {
            let transaction = try checkVerified(result)
            transactions.append(QwishStoreKitVerifiedTransaction(
                transaction: transaction,
                signedTransactionInfo: result.jwsRepresentation
            ))
        }
        return transactions
    }

    public func restorePurchases() async throws -> [QwishStoreKitVerifiedTransaction] {
        try await AppStore.sync()
        var restored: [QwishStoreKitVerifiedTransaction] = []
        for await result in Transaction.currentEntitlements {
            let transaction = try checkVerified(result)
            let verified = QwishStoreKitVerifiedTransaction(
                transaction: transaction,
                signedTransactionInfo: result.jwsRepresentation
            )
            guard let backend = try await verifyWithBackend(orderId: nil, transaction: verified), backend.ok else {
                throw QwishStoreKitError.backendVerificationUnavailable
            }
            restored.append(verified)
        }
        return restored
    }

    public func reconcileUnfinishedTransactions() async throws -> Int {
        var reconciled = 0
        for await result in Transaction.unfinished {
            let transaction = try checkVerified(result)
            let verified = QwishStoreKitVerifiedTransaction(
                transaction: transaction,
                signedTransactionInfo: result.jwsRepresentation
            )
            guard let backend = try await verifyWithBackend(orderId: nil, transaction: verified), backend.ok else {
                throw QwishStoreKitError.backendVerificationUnavailable
            }
            await transaction.finish()
            reconciled += 1
        }
        return reconciled
    }

    public func listenForVerifiedTransactions(
        _ handler: @escaping (QwishStoreKitVerifiedTransaction) async -> Bool
    ) -> Task<Void, Never> {
        Task {
            for await result in Transaction.updates {
                guard case .verified(let transaction) = result else { continue }
                let shouldFinish = await handler(QwishStoreKitVerifiedTransaction(
                    transaction: transaction,
                    signedTransactionInfo: result.jwsRepresentation
                ))
                if shouldFinish {
                    await transaction.finish()
                }
            }
        }
    }

    public func verifyWithBackend(
        orderId: String? = nil,
        transaction: QwishStoreKitVerifiedTransaction
    ) async throws -> QwishAppleIAPVerificationResponse? {
        guard let apiClient else { return nil }
        let token = try tokenStore?.loadToken()
        return try await apiClient.verifyAppleIAP(
            orderId: orderId,
            productId: transaction.productID,
            transactionId: transaction.transactionID,
            originalTransactionId: transaction.originalTransactionID,
            signedTransactionInfo: transaction.signedTransactionInfo,
            bearerToken: token
        )
    }

    private func checkVerified<T>(_ result: VerificationResult<T>) throws -> T {
        switch result {
        case .verified(let value):
            return value
        case .unverified:
            throw QwishStoreKitError.unverifiedTransaction
        }
    }
}
#endif
