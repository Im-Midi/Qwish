import Foundation
import QwishCore

#if canImport(StoreKit)
import StoreKit

@MainActor
@available(iOS 16.0, macOS 13.0, *)
public final class QwishStoreKitViewModel: ObservableObject {
    private let storeKitService: QwishStoreKitService
    private var transactionListener: Task<Void, Never>?

    @Published public private(set) var products: [Product] = []
    @Published public private(set) var entitlements: [QwishStoreKitVerifiedTransaction] = []
    @Published public private(set) var isLoading = false
    @Published public private(set) var isPurchasing = false
    @Published public private(set) var statusMessage: String?
    @Published public private(set) var errorMessage: String?

    public init(storeKitService: QwishStoreKitService) {
        self.storeKitService = storeKitService
    }

    public func loadProducts(productIDs: [String] = QwishIAPProductID.requiredLaunchProductIDs) async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            products = try await storeKitService.products(productIDs: productIDs)
            statusMessage = products.isEmpty ? "App Store Connect 尚未返回商品" : "已加载 \(products.count) 个 Apple IAP 商品"
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func restorePurchases() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            entitlements = try await storeKitService.restorePurchases()
            statusMessage = "已恢复 \(entitlements.count) 个有效权益"
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func reconcileUnfinishedPurchases() async {
        do {
            let count = try await storeKitService.reconcileUnfinishedTransactions()
            if count > 0 {
                statusMessage = "已补发 \(count) 笔未完成购买"
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func startTransactionListener() {
        guard transactionListener == nil else { return }
        transactionListener = storeKitService.listenForVerifiedTransactions { [weak self] transaction in
            guard let self else { return false }
            return await self.confirmTransactionWithBackend(transaction)
        }
    }

    public func stopTransactionListener() {
        transactionListener?.cancel()
        transactionListener = nil
    }

    public func product(for kind: QwishAppleIAPOrderKind) -> Product? {
        products.first { $0.id == kind.productID }
    }

    public func purchase(kind: QwishAppleIAPOrderKind) async {
        guard let product = product(for: kind) else {
            errorMessage = "未找到 Apple IAP 商品：\(kind.productID)"
            return
        }
        isPurchasing = true
        errorMessage = nil
        defer { isPurchasing = false }
        do {
            let outcome = try await storeKitService.purchase(product, for: kind)
            switch outcome {
            case .verified(let transaction, let backend):
                statusMessage = backend?.ok == true
                    ? "购买已验证：\(transaction.productID)"
                    : "StoreKit 已验证，等待后端确认：\(transaction.productID)"
            case .pending:
                statusMessage = "购买待确认"
            case .userCancelled:
                statusMessage = "已取消购买"
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func confirmTransactionWithBackend(_ transaction: QwishStoreKitVerifiedTransaction) async -> Bool {
        do {
            guard let backend = try await storeKitService.verifyWithBackend(transaction: transaction), backend.ok else {
                errorMessage = QwishStoreKitError.backendVerificationUnavailable.localizedDescription
                return false
            }
            statusMessage = "购买已验证：\(transaction.productID)"
            return true
        } catch {
            errorMessage = error.localizedDescription
            return false
        }
    }
}
#endif
