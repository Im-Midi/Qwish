import Foundation
import QwishCore

@MainActor
public final class QwishSessionViewModel: ObservableObject {
    public enum State: Equatable {
        case signedOut
        case loading
        case signedIn
        case failed(String)
    }

    private let authService: QwishAuthService
    private let diagnosticsService: QwishDiagnosticsService?

    @Published public private(set) var state: State = .signedOut
    @Published public private(set) var currentUser: QwishUser?
    @Published public private(set) var deleteAccountStatus: QwishDeleteAccountStatusResponse?
    @Published public private(set) var deleteAccountMessage: String?
    @Published public private(set) var feedbacks: [QwishUserFeedback] = []
    @Published public private(set) var feedbackTodayRemaining: Int?
    @Published public private(set) var feedbackDailyLimit: Int?
    @Published public private(set) var feedbackMessage: String?
    @Published public private(set) var isLoadingFeedback = false
    @Published public private(set) var isSubmittingFeedback = false
    @Published public private(set) var diagnosticsMessage: String?
    @Published public private(set) var isReportingDiagnostics = false

    public init(authService: QwishAuthService, diagnosticsService: QwishDiagnosticsService? = nil) {
        self.authService = authService
        self.diagnosticsService = diagnosticsService
    }

    public var isLoading: Bool {
        if case .loading = state { return true }
        return false
    }

    public var errorMessage: String? {
        if case .failed(let message) = state { return message }
        return nil
    }

    public func refreshCurrentUser() async {
        state = .loading
        do {
            currentUser = try await authService.currentUser()
            deleteAccountStatus = try await authService.deleteAccountStatus()
            if currentUser != nil {
                await refreshFeedbacks()
            } else {
                feedbacks = []
                feedbackTodayRemaining = nil
                feedbackDailyLimit = nil
            }
            state = currentUser == nil ? .signedOut : .signedIn
        } catch {
            currentUser = nil
            deleteAccountStatus = nil
            feedbacks = []
            feedbackTodayRemaining = nil
            feedbackDailyLimit = nil
            state = .failed(error.localizedDescription)
        }
    }

    public func login(phone: String, password: String) async {
        state = .loading
        do {
            currentUser = try await authService.login(.init(phone: phone, password: password))
            deleteAccountStatus = try? await authService.deleteAccountStatus()
            await refreshFeedbacks()
            state = .signedIn
        } catch {
            currentUser = nil
            state = .failed(error.localizedDescription)
        }
    }

    public func register(phone: String, password: String, age: Int? = nil, grade: Int? = nil, goal: String? = nil) async {
        state = .loading
        do {
            currentUser = try await authService.register(.init(
                phone: phone,
                password: password,
                age: age,
                grade: grade,
                goal: goal
            ))
            deleteAccountStatus = try? await authService.deleteAccountStatus()
            await refreshFeedbacks()
            state = .signedIn
        } catch {
            currentUser = nil
            state = .failed(error.localizedDescription)
        }
    }

    public func logout() async {
        state = .loading
        do {
            try await authService.logout()
            currentUser = nil
            deleteAccountStatus = nil
            deleteAccountMessage = nil
            feedbacks = []
            feedbackTodayRemaining = nil
            feedbackDailyLimit = nil
            feedbackMessage = nil
            state = .signedOut
        } catch {
            currentUser = nil
            state = .failed(error.localizedDescription)
        }
    }

    public func refreshDeleteAccountStatus() async {
        do {
            deleteAccountStatus = try await authService.deleteAccountStatus()
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    public func requestDeleteAccount(reason: String? = nil) async {
        state = .loading
        do {
            let response = try await authService.requestDeleteAccount(reason: reason)
            deleteAccountMessage = response.message
            deleteAccountStatus = try await authService.deleteAccountStatus()
            state = .signedIn
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    public func cancelDeleteAccount() async {
        state = .loading
        do {
            _ = try await authService.cancelDeleteAccount()
            deleteAccountMessage = nil
            deleteAccountStatus = try await authService.deleteAccountStatus()
            state = .signedIn
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    public func refreshFeedbacks() async {
        isLoadingFeedback = true
        do {
            if let response = try await authService.userFeedbacks() {
                feedbacks = response.feedbacks
                feedbackTodayRemaining = response.todayRemaining
                feedbackDailyLimit = response.dailyLimit
            }
        } catch {
            feedbackMessage = error.localizedDescription
        }
        isLoadingFeedback = false
    }

    public func submitFeedback(_ content: String) async {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            feedbackMessage = "请输入反馈内容"
            return
        }
        isSubmittingFeedback = true
        feedbackMessage = nil
        do {
            let response = try await authService.createUserFeedback(content: trimmed)
            feedbacks.insert(response.feedback, at: 0)
            feedbackTodayRemaining = response.todayRemaining
            feedbackMessage = "反馈已提交"
        } catch {
            feedbackMessage = error.localizedDescription
        }
        isSubmittingFeedback = false
    }

    public func reportNativeDiagnostics() async {
        guard let diagnosticsService else {
            diagnosticsMessage = "诊断服务未配置"
            return
        }
        isReportingDiagnostics = true
        diagnosticsMessage = nil
        let ok = await diagnosticsService.reportClientError(
            message: "iOS native manual diagnostic report",
            stack: "screen=profile",
            url: "qwish://native/profile",
            source: "ios-native-profile"
        )
        diagnosticsMessage = ok ? "诊断已上报" : "诊断上报失败"
        isReportingDiagnostics = false
    }
}
