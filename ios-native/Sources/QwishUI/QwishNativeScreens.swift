import SwiftUI
import QwishCore
import QwishAnimation
#if canImport(StoreKit)
import StoreKit
#endif

public enum QwishNativeScreen: String, CaseIterable, Identifiable, Equatable {
    case login
    case home
    case warehouse
    case wild
    case gacha
    case shop
    case profile

    public var id: String { rawValue }

    public var title: String {
        switch self {
        case .login: return "登录"
        case .home: return "首页"
        case .warehouse: return "仓库"
        case .wild: return "野外"
        case .gacha: return "抽卡"
        case .shop: return "商城"
        case .profile: return "我的"
        }
    }
}

public enum QwishNativeScreenRegistry {
    public static let requiredScreenIds = QwishNativeScreen.allCases.map(\.rawValue)

    public static func hasRequiredScreens(_ ids: [String] = requiredScreenIds) -> Bool {
        let required = Set(["login", "home", "warehouse", "wild", "gacha", "shop", "profile"])
        return required.isSubset(of: Set(ids))
    }
}

public enum QwishNativeCaptureTarget: String, CaseIterable, Identifiable, Equatable {
    case login
    case home
    case warehouse
    case wild
    case gacha
    case gachaSingle = "gacha-single"
    case gachaTen = "gacha-ten"
    case shop
    case shopMembership = "shop-membership"
    case shopCoins = "shop-coins"
    case shopStarshop = "shop-starshop"
    case profile

    public var id: String { rawValue }

    public var sourceScreen: QwishNativeScreen {
        switch self {
        case .login: return .login
        case .home: return .home
        case .warehouse: return .warehouse
        case .wild: return .wild
        case .gacha, .gachaSingle, .gachaTen: return .gacha
        case .shop, .shopMembership, .shopCoins, .shopStarshop: return .shop
        case .profile: return .profile
        }
    }

    public var screenshotFilename: String {
        "ios-native-ui-\(rawValue).png"
    }

    public var reviewFocus: String {
        switch self {
        case .login:
            return "登录/注册表单、原生安全区布局、错误和 loading 状态"
        case .home:
            return "首页 API 数据、每日学习、PK 演示和账号概览"
        case .warehouse:
            return "精灵仓库、出战精灵帧动画清晰度、无过度放大模糊"
        case .wild:
            return "野外探索、12 生肖不可野外捕捉规则、捕捉演示"
        case .gacha:
            return "抽卡页概率公示、召唤模式控件和星辉 reveal 舞台"
        case .gachaSingle:
            return "单抽已选中、本次消耗、剩余预估和主召唤按钮"
        case .gachaTen:
            return "十连已选中、折扣消耗、剩余预估和主召唤按钮"
        case .shop:
            return "商城总览、Apple IAP、App Store 价格和未成年人限制"
        case .shopMembership:
            return "会员分段、V1/V2/V3 行、App Store 价格和后端发货口径"
        case .shopCoins:
            return "金币道具分段、金币包、改名卡、Apple IAP-only 文案"
        case .shopStarshop:
            return "套装分段、星辉套装列表、App Store 商品价格状态"
        case .profile:
            return "个人页、登出、账号删除申请/撤销和 API base URL"
        }
    }
}

public enum QwishNativeCaptureTargetRegistry {
    public static let requiredTargetIds = [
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
        "profile",
    ]

    public static let requiredScreenshotFilenames = [
        "ios-native-ui-login.png",
        "ios-native-ui-home.png",
        "ios-native-ui-warehouse.png",
        "ios-native-ui-wild.png",
        "ios-native-ui-gacha.png",
        "ios-native-ui-gacha-single.png",
        "ios-native-ui-gacha-ten.png",
        "ios-native-ui-shop.png",
        "ios-native-ui-shop-membership.png",
        "ios-native-ui-shop-coins.png",
        "ios-native-ui-shop-starshop.png",
        "ios-native-ui-profile.png",
    ]

    public static func hasRequiredTargets(_ ids: [String] = QwishNativeCaptureTarget.allCases.map(\.rawValue)) -> Bool {
        Set(requiredTargetIds).isSubset(of: Set(ids))
    }
}

public enum QwishNativeNavigationLayout: String, CaseIterable, Identifiable, Equatable {
    case compactTabs
    case regularSidebar

    public var id: String { rawValue }

    public static let authenticatedScreens: [QwishNativeScreen] = [
        .home,
        .warehouse,
        .wild,
        .gacha,
        .shop,
        .profile,
    ]

    public static let universalDeviceFamilies = [
        "iPhone",
        "iPad",
    ]

    public static func preferred(horizontalSizeClassDescription: String?) -> QwishNativeNavigationLayout {
        horizontalSizeClassDescription == "regular" ? .regularSidebar : .compactTabs
    }
}

public enum QwishNativeLaunchReviewCopy {
    public static let zodiacWildCaptureRule = "12 生肖不进入野外捕捉池，只能合成或商城/抽卡获得。"
    public static let gachaProbabilityDisclosure = "实际抽取先按服务端 rarityWeight 选择稀有度，再在该稀有度候选池内等概率发放；12 生肖精灵不进入野外捕捉池，只能通过合成或商城/抽卡获得。"
    public static let appleIapOnly = "iOS 数字商品仅通过 Apple In-App Purchase 购买。"
    public static let appleIapFulfillment = "金币包和改名卡由 Apple 确认购买后自动到账。"
    public static let membershipFulfillment = "会员购买由 Apple 确认，权益以账号中的生效状态为准。"
    public static let minorRefundNote = "疑似未成年人异常消费可由监护人联系支持核对；退款申请由 Apple 按平台规则和适用法律处理，后端依据 Apple 通知同步权益。"
    public static let appStorePriceSource = "以 App Store 商品页为准"
    public static let backendAppleIapFulfillment = "Apple 确认后自动到账"
    public static let minorUnder8Title = "8 周岁以下"
    public static let minorUnder8Limit = "不可充值"
    public static let minor8To16Title = "8-16 周岁"
    public static let minor8To16Limit = "单次≤50 元 / 每月≤200 元"
    public static let minor16To18Title = "16-18 周岁"
    public static let minor16To18Limit = "单次≤100 元 / 每月≤400 元"
    public static let minorPaymentLimits = [
        "\(minorUnder8Title)：\(minorUnder8Limit)",
        "\(minor8To16Title)：\(minor8To16Limit)",
        "\(minor16To18Title)：\(minor16To18Limit)"
    ]
    public static let requiredNativeUiReadinessCopy = [
        zodiacWildCaptureRule,
        gachaProbabilityDisclosure,
        appleIapOnly,
        appleIapFulfillment,
        membershipFulfillment,
        minorRefundNote,
        appStorePriceSource,
        backendAppleIapFulfillment
    ] + minorPaymentLimits
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishRootView: View {
    private let apiConfiguration: QwishAPIConfiguration
    private let captureTarget: QwishNativeCaptureTarget?
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @StateObject private var session: QwishSessionViewModel
    @StateObject private var gameData: QwishGameDashboardViewModel
    @StateObject private var storeKit: QwishStoreKitViewModel
    @State private var selectedScreen: QwishNativeScreen

    public init(
        apiConfiguration: QwishAPIConfiguration,
        tokenStore: QwishTokenStore = QwishKeychainTokenStore(),
        captureTargetID: String? = nil
    ) {
        self.apiConfiguration = apiConfiguration
        let captureTarget = captureTargetID.flatMap(QwishNativeCaptureTarget.init(rawValue:))
        self.captureTarget = captureTarget
        let client = QwishAPIClient(configuration: apiConfiguration)
        let auth = QwishAuthService(apiClient: client, tokenStore: tokenStore)
        let game = QwishGameService(apiClient: client, tokenStore: tokenStore)
        let storeKit = QwishStoreKitService(apiClient: client, tokenStore: tokenStore)
        let diagnostics = QwishDiagnosticsService(apiClient: client, tokenStore: tokenStore)
        _session = StateObject(wrappedValue: QwishSessionViewModel(authService: auth, diagnosticsService: diagnostics))
        _gameData = StateObject(wrappedValue: QwishGameDashboardViewModel(gameService: game))
        _storeKit = StateObject(wrappedValue: QwishStoreKitViewModel(storeKitService: storeKit))
        _selectedScreen = State(initialValue: captureTarget?.sourceScreen == .login ? .home : (captureTarget?.sourceScreen ?? .home))
    }

    public var body: some View {
        Group {
            if session.currentUser == nil {
                QwishLoginView(session: session, captureTarget: captureTarget)
            } else {
                authenticatedApp
            }
        }
        .task {
            await session.refreshCurrentUser()
        }
        .task(id: session.currentUser?.id) {
            guard session.currentUser != nil else {
                storeKit.stopTransactionListener()
                return
            }
            storeKit.startTransactionListener()
            await gameData.refreshAll()
            await storeKit.reconcileUnfinishedPurchases()
        }
    }

    @ViewBuilder
    private var authenticatedApp: some View {
        switch currentNavigationLayout {
        case .compactTabs:
            appTabs
        case .regularSidebar:
            appSidebar
        }
    }

    private var currentNavigationLayout: QwishNativeNavigationLayout {
        QwishNativeNavigationLayout.preferred(
            horizontalSizeClassDescription: horizontalSizeClass == .regular ? "regular" : "compact"
        )
    }

    private var appTabs: some View {
        TabView(selection: $selectedScreen) {
            screenContent(for: .home)
                .tabItem { Label(QwishNativeScreen.home.title, systemImage: "house.fill") }
                .tag(QwishNativeScreen.home)
            screenContent(for: .warehouse)
                .tabItem { Label(QwishNativeScreen.warehouse.title, systemImage: "shippingbox.fill") }
                .tag(QwishNativeScreen.warehouse)
            screenContent(for: .wild)
                .tabItem { Label(QwishNativeScreen.wild.title, systemImage: "leaf.fill") }
                .tag(QwishNativeScreen.wild)
            screenContent(for: .gacha)
                .tabItem { Label(QwishNativeScreen.gacha.title, systemImage: "sparkles") }
                .tag(QwishNativeScreen.gacha)
            screenContent(for: .shop)
                .tabItem { Label(QwishNativeScreen.shop.title, systemImage: "cart.fill") }
                .tag(QwishNativeScreen.shop)
            screenContent(for: .profile)
                .tabItem { Label(QwishNativeScreen.profile.title, systemImage: "person.crop.circle.fill") }
                .tag(QwishNativeScreen.profile)
        }
    }

    private var appSidebar: some View {
        NavigationSplitView {
            List(QwishNativeNavigationLayout.authenticatedScreens, selection: $selectedScreen) { screen in
                Label(screen.title, systemImage: systemImage(for: screen))
                    .tag(screen)
            }
            .navigationTitle("Qwish")
        } detail: {
            screenContent(for: selectedScreen)
        }
    }

    @ViewBuilder
    private func screenContent(for screen: QwishNativeScreen) -> some View {
        switch screen {
        case .login:
            QwishLoginView(session: session, captureTarget: captureTarget)
        case .home:
            QwishHomeView(
                gameData: gameData,
                remoteAssetBaseURL: apiConfiguration.baseURL,
                captureTarget: captureTarget
            )
        case .warehouse:
            QwishWarehouseView(
                gameData: gameData,
                remoteAssetBaseURL: apiConfiguration.baseURL,
                captureTarget: captureTarget
            )
        case .wild:
            QwishWildView(
                gameData: gameData,
                remoteAssetBaseURL: apiConfiguration.baseURL,
                captureTarget: captureTarget
            )
        case .gacha:
            QwishGachaView(
                gameData: gameData,
                remoteAssetBaseURL: apiConfiguration.baseURL,
                initialCaptureTarget: captureTarget
            )
        case .shop:
            QwishShopView(gameData: gameData, storeKit: storeKit, initialCaptureTarget: captureTarget)
        case .profile:
            QwishProfileView(apiConfiguration: apiConfiguration, session: session, user: session.currentUser, captureTarget: captureTarget) {
                await session.logout()
            }
        }
    }

    private func systemImage(for screen: QwishNativeScreen) -> String {
        switch screen {
        case .login:
            return "lock.fill"
        case .home:
            return "house.fill"
        case .warehouse:
            return "shippingbox.fill"
        case .wild:
            return "leaf.fill"
        case .gacha:
            return "sparkles"
        case .shop:
            return "cart.fill"
        case .profile:
            return "person.crop.circle.fill"
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishLoginView: View {
    @ObservedObject private var session: QwishSessionViewModel
    private let captureTarget: QwishNativeCaptureTarget?
    @State private var phone = ""
    @State private var password = ""
    @State private var ageText = "9"
    @State private var gradeText = "3"
    @State private var goalText = "快乐学习"

    public init(session: QwishSessionViewModel, captureTarget: QwishNativeCaptureTarget? = nil) {
        self.session = session
        self.captureTarget = captureTarget
    }

    public var body: some View {
        NavigationStack {
            Form {
                QwishNativeCaptureReviewBanner(screen: .login, captureTarget: captureTarget)
                Section("账号") {
                    TextField("手机号", text: $phone)
                    SecureField("密码", text: $password)
                        .textContentType(.password)
                }
                Section("注册档案") {
                    TextField("年龄", text: $ageText)
                    TextField("年级", text: $gradeText)
                    TextField("学习目标", text: $goalText)
                    Text("注册时会把年龄、年级和目标提交给后端，用于学习内容分级、未成年人保护和每日任务。")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Section {
                    Button("登录 Qwish") {
                        Task { await session.login(phone: phone, password: password) }
                    }
                    .disabled(session.isLoading || phone.isEmpty || password.isEmpty)
                        .buttonStyle(.borderedProminent)
                    Button("注册新账号") {
                        Task {
                            await session.register(
                                phone: phone,
                                password: password,
                                age: parsedAge,
                                grade: parsedGrade,
                                goal: trimmedGoal
                            )
                        }
                    }
                    .disabled(session.isLoading || phone.isEmpty || password.isEmpty || !registrationProfileValid)
                    if session.isLoading {
                        ProgressView()
                    }
                    if let message = session.errorMessage {
                        Text(message)
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle(QwishNativeScreen.login.title)
        }
    }

    private var parsedAge: Int? {
        Int(ageText.trimmingCharacters(in: .whitespacesAndNewlines))
    }

    private var parsedGrade: Int? {
        Int(gradeText.trimmingCharacters(in: .whitespacesAndNewlines))
    }

    private var trimmedGoal: String? {
        let value = goalText.trimmingCharacters(in: .whitespacesAndNewlines)
        return value.isEmpty ? nil : value
    }

    private var registrationProfileValid: Bool {
        guard let age = parsedAge, let grade = parsedGrade else { return false }
        return (4...18).contains(age) && (1...16).contains(grade)
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishHomeView: View {
    @ObservedObject private var gameData: QwishGameDashboardViewModel
    private let remoteAssetBaseURL: URL
    private let captureTarget: QwishNativeCaptureTarget?
    @State private var pathAnswerText = ""
    @State private var wrongBookAnswerText = ""
    @State private var dailyAnswerText = ""
    @State private var dungeonAnswerText = ""
    @State private var friendSearchText = ""
    @State private var privateMessageText = ""
    @State private var coopCorrectText = ""
    @State private var coopTotalText = ""

    public init(
        gameData: QwishGameDashboardViewModel,
        remoteAssetBaseURL: URL,
        captureTarget: QwishNativeCaptureTarget? = nil
    ) {
        self.gameData = gameData
        self.remoteAssetBaseURL = remoteAssetBaseURL
        self.captureTarget = captureTarget
    }

    public var body: some View {
        NavigationStack {
            List {
                QwishNativeCaptureReviewBanner(screen: .home, captureTarget: captureTarget)
                Section("今日学习") {
                    QwishMetricRow(title: "答题目标", value: dailyAnsweredText)
                    QwishMetricRow(title: "正确目标", value: dailyCorrectText)
                    QwishMetricRow(title: "状态", value: dailyStatusText)
                    if let lesson = gameData.currentDailyLesson {
                        QwishMetricRow(
                            title: "训练进度",
                            value: "\(lesson.progress.index + 1)/\(lesson.progress.count) · 答对 \(lesson.progress.correct)"
                        )
                        Text(lesson.question.prompt)
                        if let choices = questionChoices(lesson.question), !choices.isEmpty {
                            ForEach(choices, id: \.self) { choice in
                                Button(choice) {
                                    Task { await gameData.answerCurrentDailyLesson(choice) }
                                }
                                .disabled(gameData.isAnsweringLesson)
                            }
                        } else {
                            TextField("输入答案", text: $dailyAnswerText)
                            Button("提交训练答案") {
                                let answer = dailyAnswerText
                                dailyAnswerText = ""
                                Task { await gameData.answerCurrentDailyLesson(answer) }
                            }
                            .disabled(gameData.isAnsweringLesson || dailyAnswerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    } else {
                        Button("开始 5 题训练") {
                            Task { await gameData.startDailyLesson() }
                        }
                        .disabled(gameData.isStartingDailyLesson || gameData.dashboard?.activePet == nil)
                        Button("领取每日奖励") {
                            Task { await gameData.claimDailyReward() }
                        }
                        .disabled(!canClaimDailyReward || gameData.isClaimingDailyReward)
                        if gameData.dashboard?.activePet == nil {
                            Text("请先获得或选择一只训练精灵")
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                if gameData.isStartingDailyLesson {
                    Section {
                        ProgressView("正在生成今日训练")
                    }
                }
                if gameData.isClaimingDailyReward {
                    Section {
                        ProgressView("正在领取每日奖励")
                    }
                }
                if let message = gameData.dailyActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(pathMessageColor(message))
                    }
                }
                Section("学习路径") {
                    if let challenge = gameData.currentPathChallenge {
                        QwishMetricRow(title: "节点", value: challenge.node.title ?? challenge.node.id)
                        QwishMetricRow(
                            title: "进度",
                            value: "\(challenge.progress.index + 1)/\(challenge.progress.count) · 答对 \(challenge.progress.correct)"
                        )
                        Text(challenge.question.prompt)
                        if let choices = challenge.question.choices, !choices.isEmpty {
                            ForEach(choices, id: \.self) { choice in
                                Button(choice) {
                                    Task { await gameData.answerCurrentPathChallenge(choice) }
                                }
                                .disabled(gameData.isAnsweringPathChallenge)
                            }
                        } else {
                            TextField("输入答案", text: $pathAnswerText)
                            Button("提交答案") {
                                let answer = pathAnswerText
                                pathAnswerText = ""
                                Task { await gameData.answerCurrentPathChallenge(answer) }
                            }
                            .disabled(gameData.isAnsweringPathChallenge || pathAnswerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    } else {
                        QwishMetricRow(title: "下一节点", value: nextLearningNodeText)
                        QwishMetricRow(title: "路径节点", value: String(gameData.learningPath?.nodes.count ?? 0))
                        Button("开始下一节点挑战") {
                            Task { await gameData.startNextPathChallenge() }
                        }
                        .disabled(gameData.isStartingPathChallenge || gameData.dashboard?.activePet == nil)
                        if gameData.dashboard?.activePet == nil {
                            Text("请先获得或选择一只训练精灵")
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                if gameData.isStartingPathChallenge {
                    Section {
                        ProgressView("正在生成节点挑战")
                    }
                }
                if gameData.isAnsweringPathChallenge {
                    Section {
                        ProgressView("正在判题")
                    }
                }
                if let message = gameData.pathActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(pathMessageColor(message))
                    }
                }
                Section("知识天梯") {
                    if let status = gameData.knowledgeLadderStatus {
                        QwishMetricRow(title: "开放状态", value: status.isOpen ? "今日开放" : "等待开放")
                        QwishMetricRow(title: "今日额度", value: "\(status.dailyUsed ?? 0)/\(status.dailyLimit ?? 10)")
                        QwishMetricRow(title: "总进度", value: "\(status.currentProgress ?? 0)/\(status.totalQuestions ?? 0)")
                        if status.isOpen {
                            if let question = gameData.currentKnowledgeLadderQuestion {
                                QwishMetricRow(title: "海岸", value: knowledgeLadderSubjectText(question.subject ?? gameData.selectedKnowledgeLadderSubject))
                                if let difficulty = question.difficulty {
                                    QwishMetricRow(title: "难度", value: "D\(difficulty)")
                                }
                                Text(question.displayPrompt)
                                ForEach(Array(question.choices.prefix(4).enumerated()), id: \.offset) { index, choice in
                                    let letter = ["A", "B", "C", "D"][index]
                                    Button("\(letter). \(choice)") {
                                        Task { await gameData.answerCurrentKnowledgeLadderQuestion(choice: letter) }
                                    }
                                    .disabled(gameData.isAnsweringKnowledgeLadder)
                                }
                            } else {
                                ForEach(status.coasts.prefix(4)) { coast in
                                    VStack(alignment: .leading, spacing: 6) {
                                        QwishMetricRow(title: "\(coast.label ?? coast.key)海岸", value: knowledgeLadderCoastProgressText(coast))
                                        Button("启航答题") {
                                            Task { await gameData.startKnowledgeLadderQuestion(subject: coast.key) }
                                        }
                                        .disabled(gameData.isStartingKnowledgeLadderQuestion)
                                    }
                                }
                                if status.coasts.isEmpty {
                                    Text("暂无开放海岸")
                                        .foregroundStyle(.secondary)
                                }
                            }
                        } else {
                            QwishMetricRow(title: "下次开放", value: status.nextOpenAt ?? "待定")
                            if status.history.isEmpty {
                                Text("还没有天梯记录，等开放日首战。")
                                    .foregroundStyle(.secondary)
                            } else {
                                ForEach(status.history.prefix(3)) { item in
                                    QwishMetricRow(
                                        title: item.date ?? item.at ?? "历史记录",
                                        value: "\(item.correct == true ? "答对" : "未答对") · +\(item.exp ?? 0) EXP"
                                    )
                                }
                            }
                        }
                    } else {
                        Text("加载天梯状态后可查看开放日、今日额度、海岸进度和最近记录。")
                            .foregroundStyle(.secondary)
                    }
                    Button(gameData.knowledgeLadderStatus == nil ? "加载知识天梯" : "刷新知识天梯") {
                        Task { await gameData.refreshKnowledgeLadder() }
                    }
                    .disabled(gameData.isLoadingKnowledgeLadder)
                }
                if gameData.isLoadingKnowledgeLadder {
                    Section {
                        ProgressView("正在加载知识天梯")
                    }
                }
                if gameData.isStartingKnowledgeLadderQuestion {
                    Section {
                        ProgressView("正在生成天梯题")
                    }
                }
                if gameData.isAnsweringKnowledgeLadder {
                    Section {
                        ProgressView("正在提交天梯答案")
                    }
                }
                if let message = gameData.knowledgeLadderActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(pathMessageColor(message))
                    }
                }
                Section("错题复习") {
                    if let retry = gameData.currentWrongBookRetry {
                        QwishMetricRow(title: "原题", value: retry.reviewOf.question)
                        QwishMetricRow(
                            title: "进度",
                            value: "\(retry.progress.index + 1)/\(retry.progress.count) · 答对 \(retry.progress.correct)"
                        )
                        Text(retry.question.prompt)
                        if let choices = questionChoices(retry.question), !choices.isEmpty {
                            ForEach(choices, id: \.self) { choice in
                                Button(choice) {
                                    Task { await gameData.answerCurrentWrongBookReview(choice) }
                                }
                                .disabled(gameData.isAnsweringLesson)
                            }
                        } else {
                            TextField("输入答案", text: $wrongBookAnswerText)
                            Button("提交复习答案") {
                                let answer = wrongBookAnswerText
                                wrongBookAnswerText = ""
                                Task { await gameData.answerCurrentWrongBookReview(answer) }
                            }
                            .disabled(gameData.isAnsweringLesson || wrongBookAnswerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    } else {
                        QwishMetricRow(title: "待复习", value: "\(gameData.wrongBook.count)")
                        ForEach(Array(gameData.wrongBook.prefix(3).enumerated()), id: \.element.id) { _, item in
                            VStack(alignment: .leading, spacing: 6) {
                                QwishMetricRow(title: item.knowledgePoint ?? item.subject ?? "错题", value: item.given ?? "未作答")
                                Text(item.question)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(2)
                                Button("重练同类题") {
                                    Task { await gameData.startWrongBookRetry(item) }
                                }
                                .disabled(gameData.isStartingWrongBookRetry || gameData.dashboard?.activePet == nil)
                            }
                        }
                        Button("重练最近错题") {
                            Task { await gameData.startWrongBookRetry() }
                        }
                        .disabled(gameData.isStartingWrongBookRetry || gameData.wrongBook.isEmpty || gameData.dashboard?.activePet == nil)
                        if gameData.dashboard?.activePet == nil {
                            Text("请先获得或选择一只训练精灵")
                                .foregroundStyle(.secondary)
                        } else if gameData.wrongBook.isEmpty {
                            Text("还没有错题，继续完成训练即可自动记录。")
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                if gameData.isStartingWrongBookRetry {
                    Section {
                        ProgressView("正在生成错题重练")
                    }
                }
                if gameData.isAnsweringLesson && gameData.currentWrongBookRetry != nil {
                    Section {
                        ProgressView("正在提交复习答案")
                    }
                }
                if let message = gameData.wrongBookActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(pathMessageColor(message))
                    }
                }
                Section("学习副本") {
                    if let lesson = gameData.currentDungeonLesson {
                        QwishMetricRow(title: "副本", value: lesson.dungeon.name ?? lesson.dungeon.id)
                        QwishMetricRow(title: "科目", value: dungeonSubjectText(lesson.dungeon))
                        QwishMetricRow(
                            title: "进度",
                            value: "\(lesson.progress.index + 1)/\(lesson.progress.count) · 答对 \(lesson.progress.correct)"
                        )
                        Text(lesson.question.prompt)
                        if let choices = questionChoices(lesson.question), !choices.isEmpty {
                            ForEach(choices, id: \.self) { choice in
                                Button(choice) {
                                    Task { await gameData.answerCurrentDungeonLesson(choice) }
                                }
                                .disabled(gameData.isAnsweringLesson)
                            }
                        } else {
                            TextField("输入答案", text: $dungeonAnswerText)
                            Button("提交副本答案") {
                                let answer = dungeonAnswerText
                                dungeonAnswerText = ""
                                Task { await gameData.answerCurrentDungeonLesson(answer) }
                            }
                            .disabled(gameData.isAnsweringLesson || dungeonAnswerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    } else {
                        QwishMetricRow(title: "可选副本", value: String(gameData.dungeons.count))
                        ForEach(gameData.dungeons.prefix(3)) { dungeon in
                            VStack(alignment: .leading, spacing: 6) {
                                QwishMetricRow(title: dungeon.name ?? dungeon.id, value: dungeonMetaText(dungeon))
                                if let description = dungeon.description {
                                    Text(description)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(2)
                                }
                                QwishMetricRow(title: "通关奖励", value: dungeon.rewardItem ?? "-")
                                Button("进入副本") {
                                    Task { await gameData.startDungeon(dungeon) }
                                }
                                .disabled(gameData.isStartingDungeon || gameData.dashboard?.activePet == nil)
                            }
                        }
                        if gameData.dashboard?.activePet == nil {
                            Text("请先获得或选择一只训练精灵")
                                .foregroundStyle(.secondary)
                        } else if gameData.dungeons.isEmpty {
                            Text("暂无可进入的副本")
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                if gameData.isStartingDungeon {
                    Section {
                        ProgressView("正在进入学习副本")
                    }
                }
                if gameData.isAnsweringLesson && gameData.currentDungeonLesson != nil {
                    Section {
                        ProgressView("正在提交副本答案")
                    }
                }
                if let message = gameData.dungeonActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(pathMessageColor(message))
                    }
                }
                Section("共同副本") {
                    QwishMetricRow(title: "会话", value: "\(gameData.coopSessions.count)")
                    Button("刷新共同副本") {
                        Task { await gameData.refreshCoopSessions() }
                    }
                    .disabled(isCoopBusy)
                    if let friend = gameData.friends.first, let dungeon = gameData.dungeons.first {
                        QwishMetricRow(title: "推荐副本", value: dungeon.name ?? dungeon.id)
                        QwishMetricRow(title: "邀请好友", value: friendName(friend))
                        Button("邀请共同副本") {
                            Task { await gameData.inviteCoopDungeon(friend: friend, dungeon: dungeon) }
                        }
                        .disabled(isCoopBusy || gameData.dashboard?.activePet == nil)
                    } else {
                        Text("需要至少一位好友和一个可用学习副本。")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(gameData.coopSessions.prefix(3)) { session in
                        VStack(alignment: .leading, spacing: 6) {
                            QwishMetricRow(title: session.dungeon.name ?? session.dungeon.id, value: coopStatusText(session.status))
                            QwishMetricRow(title: "伙伴", value: coopPartnerText(session))
                            if session.permissions?.canJoin == true {
                                Button("加入共同副本") {
                                    Task { await gameData.joinCoopDungeonSession(session) }
                                }
                                .disabled(isCoopBusy)
                            }
                            if session.permissions?.canStart == true {
                                Button("开始共同副本") {
                                    Task { await gameData.startCoopDungeonSession(session) }
                                }
                                .disabled(isCoopBusy)
                            }
                            if session.permissions?.canSubmitResult == true {
                                HStack {
                                    TextField("答对", text: $coopCorrectText)
                                    TextField("总题", text: $coopTotalText)
                                    Button("提交共同副本结果") {
                                        let correct = coopCorrectText
                                        let total = coopTotalText
                                        coopCorrectText = ""
                                        coopTotalText = ""
                                        Task { await gameData.submitCoopDungeonResult(session, correctText: correct, totalText: total) }
                                    }
                                    .disabled(isCoopBusy || coopCorrectText.isEmpty || coopTotalText.isEmpty)
                                }
                            }
                            if session.permissions?.canCancel == true {
                                Button("取消共同副本") {
                                    Task { await gameData.cancelCoopDungeonSession(session) }
                                }
                                .disabled(isCoopBusy)
                            }
                            if let summary = session.result?.summary {
                                QwishMetricRow(title: "结算", value: "\(summary.totalCorrect ?? 0)/\(summary.totalQuestions ?? 0)")
                            }
                        }
                    }
                }
                if gameData.isLoadingCoopSessions {
                    Section {
                        ProgressView("正在加载共同副本")
                    }
                }
                if gameData.isCreatingCoopSession {
                    Section {
                        ProgressView("正在邀请好友")
                    }
                }
                if gameData.isUpdatingCoopSession || gameData.isSubmittingCoopResult {
                    Section {
                        ProgressView("正在处理共同副本")
                    }
                }
                if let message = gameData.coopActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(pathMessageColor(message))
                    }
                }
                Section("PK 演示") {
                    QwishNativeAnimationStageView(
                        scene: .battle,
                        primaryCreatureId: gameData.dashboard?.activePet?.pokemonId,
                        remoteAssetBaseURL: remoteAssetBaseURL
                    )
                        .frame(height: 154)
                }
                Section("好友与私信") {
                    QwishMetricRow(title: "好友", value: "\(gameData.friends.count)")
                    QwishMetricRow(title: "待处理", value: "\(gameData.pendingFriends.count)")
                    Button("刷新好友") {
                        Task { await gameData.refreshFriends() }
                    }
                    .disabled(isSocialBusy)
                    HStack {
                        TextField("搜索用户名", text: $friendSearchText)
                        Button("搜索") {
                            Task { await gameData.searchUsers(friendSearchText) }
                        }
                        .disabled(isSocialBusy || friendSearchText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    ForEach(gameData.friendSearchResults.prefix(3)) { user in
                        VStack(alignment: .leading, spacing: 6) {
                            QwishMetricRow(title: user.username ?? "用户 \(user.id)", value: "精灵 \(user.pokemonCount ?? 0)")
                            Button("发送好友申请") {
                                Task { await gameData.requestFriend(user) }
                            }
                            .disabled(isSocialBusy)
                        }
                    }
                    ForEach(gameData.pendingFriends.prefix(3)) { friendship in
                        VStack(alignment: .leading, spacing: 6) {
                            QwishMetricRow(title: friendName(friendship), value: pendingDirectionText(friendship))
                            if friendship.direction == "incoming" {
                                HStack {
                                    Button("通过") {
                                        Task { await gameData.acceptFriendRequest(friendship) }
                                    }
                                    .disabled(isSocialBusy)
                                    Button("拒绝") {
                                        Task { await gameData.rejectFriendRequest(friendship) }
                                    }
                                    .disabled(isSocialBusy)
                                }
                            } else {
                                Text("等待对方通过")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                    ForEach(gameData.friends.prefix(3)) { friendship in
                        VStack(alignment: .leading, spacing: 6) {
                            QwishMetricRow(title: friendName(friendship), value: "精灵 \(friendship.user.pokemonCount ?? 0)")
                            HStack {
                                Button("查看伙伴") {
                                    Task { await gameData.loadFriendPokemon(friendship) }
                                }
                                .disabled(isSocialBusy)
                                Button("私信记录") {
                                    Task { await gameData.loadPrivateMessages(friendship) }
                                }
                                .disabled(isSocialBusy)
                            }
                            Button("移除好友") {
                                Task { await gameData.deleteFriend(friendship) }
                            }
                            .disabled(isSocialBusy)
                        }
                    }
                    if let selected = gameData.selectedFriend {
                        QwishMetricRow(title: "当前好友", value: friendName(selected))
                        ForEach(gameData.selectedFriendPokemon.prefix(3)) { pet in
                            QwishMetricRow(title: friendPetName(pet), value: "Lv.\(pet.level ?? 1) · \(friendPetSourceText(pet.source))")
                        }
                        ForEach(gameData.privateMessages.suffix(3)) { message in
                            VStack(alignment: .leading, spacing: 4) {
                                QwishMetricRow(title: message.fromUsername ?? "用户 \(message.fromUserId)", value: message.createdAt ?? "-")
                                Text(message.content)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(2)
                            }
                        }
                        HStack {
                            TextField("输入私信", text: $privateMessageText)
                            Button("发送私信") {
                                let content = privateMessageText
                                privateMessageText = ""
                                Task { await gameData.sendPrivateMessage(to: selected, content: content) }
                            }
                            .disabled(isSocialBusy || privateMessageText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    }
                }
                if gameData.isLoadingFriends {
                    Section {
                        ProgressView("正在加载好友")
                    }
                }
                if gameData.isSearchingUsers {
                    Section {
                        ProgressView("正在搜索用户")
                    }
                }
                if gameData.isLoadingFriendPokemon {
                    Section {
                        ProgressView("正在读取好友精灵")
                    }
                }
                if gameData.isLoadingPrivateMessages || gameData.isSendingPrivateMessage {
                    Section {
                        ProgressView("正在处理私信")
                    }
                }
                if let message = gameData.socialActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(pathMessageColor(message))
                    }
                }
                Section("账号概览") {
                    QwishMetricRow(title: "金币", value: String(gameData.dashboard?.user.coins ?? 0))
                    QwishMetricRow(title: "精灵", value: String(gameData.dashboard?.user.pokemon?.count ?? 0))
                    QwishMetricRow(title: "图鉴", value: pokedexSummaryText)
                }
                Section("图鉴进度") {
                    QwishMetricRow(title: "已见", value: String(gameData.pokedexView?.summary.seenCount ?? 0))
                    QwishMetricRow(title: "已捕获", value: String(gameData.pokedexView?.summary.caughtCount ?? gameData.dashboard?.user.pokedexSummary?.owned ?? 0))
                    QwishMetricRow(title: "总数", value: String(gameData.pokedexView?.summary.total ?? gameData.pokedex.count))
                    ForEach(pokedexPreviewEntries) { entry in
                        QwishMetricRow(
                            title: entry.pokemon.displayName ?? entry.pokemon.name ?? "精灵 \(entry.pokemon.id)",
                            value: pokedexEntryStatus(entry)
                        )
                    }
                }
                Section("快捷入口") {
                    Button("知识天梯") {
                        Task { await gameData.refreshKnowledgeLadder() }
                    }
                    .disabled(gameData.isLoadingKnowledgeLadder)
                    Button("学习副本") {
                        if let dungeon = gameData.dungeons.first {
                            Task { await gameData.startDungeon(dungeon) }
                        }
                    }
                    .disabled(gameData.dungeons.isEmpty || gameData.isStartingDungeon || gameData.dashboard?.activePet == nil)
                    Button("错题复习") {
                        Task { await gameData.startWrongBookRetry() }
                    }
                    .disabled(gameData.wrongBook.isEmpty || gameData.isStartingWrongBookRetry)
                }
                QwishDataStateSection(isLoading: gameData.isLoading, errorMessage: gameData.errorMessage) {
                    Task { await gameData.refreshAll() }
                }
            }
            .navigationTitle(QwishNativeScreen.home.title)
            .task {
                if gameData.knowledgeLadderStatus == nil {
                    await gameData.refreshKnowledgeLadder()
                }
            }
        }
    }

    private var pokedexSummaryText: String {
        if let summary = gameData.pokedexView?.summary {
            return "\(summary.caughtCount)/\(summary.total)"
        }
        guard let summary = gameData.dashboard?.user.pokedexSummary else {
            return "\(gameData.pokedex.count)"
        }
        let owned = summary.owned ?? 0
        let total = summary.total ?? gameData.pokedex.count
        return "\(owned)/\(total)"
    }

    private var dailyAnsweredText: String {
        let daily = gameData.dailyStatus
        return "\(daily?.answered ?? 0)/\(daily?.goals.answered ?? 10)"
    }

    private var dailyCorrectText: String {
        let daily = gameData.dailyStatus
        return "\(daily?.correct ?? 0)/\(daily?.goals.correct ?? 8)"
    }

    private var dailyStatusText: String {
        guard let daily = gameData.dailyStatus else { return "未加载" }
        if daily.claimed { return "奖励已领取" }
        return daily.complete ? "可领取奖励" : "进行中"
    }

    private var canClaimDailyReward: Bool {
        guard let daily = gameData.dailyStatus else { return false }
        return daily.complete && !daily.claimed
    }

    private var pokedexPreviewEntries: [QwishPokedexEntry] {
        guard let entries = gameData.pokedexView?.entries else { return [] }
        let activeEntries = entries.filter { $0.seen || $0.caught }
        return Array((activeEntries.isEmpty ? entries : activeEntries).prefix(4))
    }

    private func pokedexEntryStatus(_ entry: QwishPokedexEntry) -> String {
        if entry.caught {
            return "已捕获 \(entry.caughtCount)"
        }
        if entry.seen {
            return "已见 \(entry.seenCount)"
        }
        return entry.tierLabel ?? entry.tier ?? "-"
    }

    private var nextLearningNodeText: String {
        guard let node = gameData.learningPath?.nextNode else { return "暂无" }
        return node.title ?? node.id
    }

    private func dungeonSubjectText(_ dungeon: QwishDungeon) -> String {
        dungeon.subjectLabel ?? dungeon.displaySubject ?? dungeon.subject ?? "-"
    }

    private func dungeonMetaText(_ dungeon: QwishDungeon) -> String {
        let subject = dungeonSubjectText(dungeon)
        let difficulty = dungeon.difficulty.map { "D\($0)" } ?? "D-"
        let count = dungeon.count.map { "\($0) 题" } ?? "- 题"
        return "\(subject) · \(difficulty) · \(count)"
    }

    private var isCoopBusy: Bool {
        gameData.isLoadingCoopSessions
            || gameData.isCreatingCoopSession
            || gameData.isUpdatingCoopSession
            || gameData.isSubmittingCoopResult
    }

    private func coopStatusText(_ status: String) -> String {
        switch status {
        case "invited": return "待加入"
        case "ready": return "可开始"
        case "in-progress": return "进行中"
        case "completed": return "已完成"
        case "cancelled": return "已取消"
        case "expired": return "已过期"
        default: return status
        }
    }

    private func coopPartnerText(_ session: QwishCoopDungeonSession) -> String {
        let currentUserId = gameData.dashboard?.user.id
        let other = session.host.id == currentUserId ? session.partner : session.host
        return other.username ?? "用户 \(other.id)"
    }

    private var isSocialBusy: Bool {
        gameData.isLoadingFriends
            || gameData.isSearchingUsers
            || gameData.isSendingFriendRequest
            || gameData.isLoadingFriendPokemon
            || gameData.isLoadingPrivateMessages
            || gameData.isSendingPrivateMessage
    }

    private func friendName(_ friendship: QwishFriendship) -> String {
        friendship.user.username ?? "用户 \(friendship.user.id)"
    }

    private func pendingDirectionText(_ friendship: QwishFriendship) -> String {
        friendship.direction == "incoming" ? "待我通过" : "已发出"
    }

    private func friendPetName(_ pet: QwishFriendPet) -> String {
        pet.nickname ?? pet.displayName ?? "精灵 \(pet.pokemonId)"
    }

    private func friendPetSourceText(_ source: String?) -> String {
        switch source {
        case "gacha": return "抽卡"
        case "wild-catch": return "野外捕捉"
        case "star-shop": return "商城"
        case "fusion": return "合成"
        case let value?: return value
        case nil: return "-"
        }
    }

    private func knowledgeLadderCoastProgressText(_ coast: QwishKnowledgeLadderCoast) -> String {
        let progress = gameData.knowledgeLadderStatus?.bySubject?[coast.key]
        return "\(progress?.progress ?? 0)/\(progress?.total ?? 50) · 掉落剩 \(knowledgeLadderDropRemaining(progress))"
    }

    private func knowledgeLadderDropRemaining(_ progress: QwishKnowledgeLadderSubjectProgress?) -> Int {
        let dropCounter = progress?.dropCounter ?? 0
        let remaining = 10 - (dropCounter % 10)
        return remaining == 0 ? 10 : remaining
    }

    private func knowledgeLadderSubjectText(_ subject: String?) -> String {
        guard let subject else { return "综合" }
        return gameData.knowledgeLadderStatus?.coasts.first(where: { $0.key == subject })?.label ?? subject
    }

    private func questionChoices(_ question: QwishLearningQuestion) -> [String]? {
        if let choices = question.choices, !choices.isEmpty {
            return choices
        }
        if question.type == "true-false" {
            return ["对", "错"]
        }
        return nil
    }

    private func pathMessageColor(_ message: String) -> Color {
        message.contains("通过")
            || message.contains("答对")
            || message.contains("开始")
            || message.contains("完成")
            || message.contains("已")
            || message.contains("找到") ? .secondary : .red
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishWarehouseView: View {
    @ObservedObject private var gameData: QwishGameDashboardViewModel
    private let remoteAssetBaseURL: URL
    private let captureTarget: QwishNativeCaptureTarget?

    public init(
        gameData: QwishGameDashboardViewModel,
        remoteAssetBaseURL: URL,
        captureTarget: QwishNativeCaptureTarget? = nil
    ) {
        self.gameData = gameData
        self.remoteAssetBaseURL = remoteAssetBaseURL
        self.captureTarget = captureTarget
    }

    public var body: some View {
        NavigationStack {
            List {
                QwishNativeCaptureReviewBanner(screen: .warehouse, captureTarget: captureTarget)
                Section("出战精灵") {
                    QwishNativeAnimationStageView(
                        scene: .movement,
                        primaryCreatureId: gameData.dashboard?.activePet?.pokemonId ?? 1,
                        remoteAssetBaseURL: remoteAssetBaseURL
                    )
                        .frame(height: 150)
                    QwishMetricRow(title: "当前", value: activePetName)
                    QwishMetricRow(title: "背包道具", value: String(gameData.dashboard?.bagCount ?? 0))
                }
                Section("精灵列表") {
                    ForEach(gameData.dashboard?.user.pokemon ?? []) { pet in
                        let species = speciesSummary(for: pet)
                        let entry = pokedexEntry(for: pet)
                        VStack(alignment: .leading, spacing: 8) {
                            QwishMetricRow(
                                title: pet.nickname ?? pet.displayName ?? "精灵 \(pet.pokemonId)",
                                value: pet.active == true ? "出战 Lv.\(pet.level ?? 1)" : "Lv.\(pet.level ?? 1)"
                            )
                            QwishMetricRow(title: "物种", value: species?.displayName ?? species?.name ?? "精灵 \(pet.pokemonId)")
                            QwishMetricRow(title: "属性", value: petTypesText(species))
                            QwishMetricRow(title: "稀有度", value: petRarityText(species: species, entry: entry))
                            QwishMetricRow(title: "来源", value: petSourceText(pet.source))
                            if let caughtCount = entry?.caughtCount {
                                QwishMetricRow(title: "图鉴记录", value: "见过 \(entry?.seenCount ?? 0) / 捕获 \(caughtCount)")
                            }
                            if let totalStats = species?.totalStats {
                                QwishMetricRow(title: "种族值", value: String(totalStats))
                            }
                            if let instanceId = pet.instanceId {
                                QwishMetricRow(title: "编号", value: shortInstanceId(instanceId))
                            }
                            if pet.active != true {
                                Button("设为出战") {
                                    Task { await gameData.setActivePet(pet) }
                                }
                                .disabled(gameData.isSettingActivePet)
                            }
                        }
                    }
                }
                if gameData.isSettingActivePet {
                    Section {
                        ProgressView("正在切换出战精灵")
                    }
                }
                if let message = gameData.activePetActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(message.contains("已切换") || message.contains("已是") ? Color.secondary : Color.red)
                    }
                }
                QwishDataStateSection(isLoading: gameData.isLoading, errorMessage: gameData.errorMessage) {
                    Task { await gameData.refreshAll() }
                }
            }
            .navigationTitle(QwishNativeScreen.warehouse.title)
        }
    }

    private var activePetName: String {
        guard let pet = gameData.dashboard?.activePet else { return "未选择" }
        return pet.nickname ?? pet.displayName ?? "精灵 \(pet.pokemonId)"
    }

    private func speciesSummary(for pet: QwishOwnedPet) -> QwishPokemonSummary? {
        if let publicSummary = gameData.pokedex.first(where: { $0.id == pet.pokemonId }) {
            return publicSummary
        }
        return gameData.pokedexView?.entries.first(where: { $0.pokemon.id == pet.pokemonId })?.pokemon
    }

    private func pokedexEntry(for pet: QwishOwnedPet) -> QwishPokedexEntry? {
        gameData.pokedexView?.entries.first(where: { $0.pokemon.id == pet.pokemonId })
    }

    private func petTypesText(_ species: QwishPokemonSummary?) -> String {
        let types = species?.types ?? []
        guard !types.isEmpty else { return "-" }
        return types.map(typeLabel).joined(separator: " / ")
    }

    private func petRarityText(species: QwishPokemonSummary?, entry: QwishPokedexEntry?) -> String {
        entry?.tierLabel ?? entry?.tier ?? species?.rarity ?? "-"
    }

    private func petSourceText(_ source: String?) -> String {
        switch source {
        case "gacha": return "抽卡"
        case "wild-catch": return "野外捕捉"
        case "star-shop": return "商城"
        case "fusion": return "合成"
        case let value?: return value
        case nil: return "-"
        }
    }

    private func shortInstanceId(_ instanceId: String) -> String {
        if instanceId.count <= 12 { return instanceId }
        return "\(instanceId.prefix(6))...\(instanceId.suffix(4))"
    }

    private func typeLabel(_ type: String) -> String {
        switch type {
        case "fire": return "火"
        case "water": return "水"
        case "grass": return "草"
        case "electric": return "电"
        case "rock": return "岩"
        case "ice": return "冰"
        case "psychic": return "念"
        case "dark": return "暗"
        case "light": return "光"
        default: return type
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishWildView: View {
    @ObservedObject private var gameData: QwishGameDashboardViewModel
    private let remoteAssetBaseURL: URL
    private let captureTarget: QwishNativeCaptureTarget?
    @State private var selectedBall = "poke-ball"

    public init(
        gameData: QwishGameDashboardViewModel,
        remoteAssetBaseURL: URL,
        captureTarget: QwishNativeCaptureTarget? = nil
    ) {
        self.gameData = gameData
        self.remoteAssetBaseURL = remoteAssetBaseURL
        self.captureTarget = captureTarget
    }

    public var body: some View {
        NavigationStack {
            List {
                QwishNativeCaptureReviewBanner(screen: .wild, captureTarget: captureTarget)
                Section("探索区域") {
                    QwishMetricRow(title: "默认区域", value: gameData.wildState?.defaultRegionId ?? "-")
                    QwishMetricRow(title: "区域数量", value: String(gameData.wildState?.regions.count ?? 0))
                    QwishMetricRow(title: "当前位置", value: gameData.wildState?.progress?.currentNodeId ?? "-")
                }
                Section("捕捉规则") {
                    Text(QwishNativeLaunchReviewCopy.zodiacWildCaptureRule)
                }
                Section("野外行动") {
                    Button("寻找精灵") {
                        Task { await gameData.findWildEncounter() }
                    }
                    .disabled(isWildActionBusy)
                    if let encounter = gameData.currentWildEncounter {
                        QwishMetricRow(title: "遭遇", value: wildEncounterName(encounter))
                        QwishMetricRow(title: "等级", value: "Lv.\(encounter.level)")
                        QwishMetricRow(title: "稀有度", value: encounter.tierLabel ?? encounter.tier ?? "-")
                        if encounter.requiresBattle == true && gameData.currentWildBattle?.canCatch != true {
                            Button("挑战野生精灵") {
                                Task { await gameData.challengeCurrentWildEncounter() }
                            }
                            .disabled(isWildActionBusy || gameData.dashboard?.activePet == nil)
                            if gameData.dashboard?.activePet == nil {
                                Text("请先在仓库选择出战精灵")
                                    .foregroundStyle(.secondary)
                            }
                        } else {
                            Picker("卡牌", selection: $selectedBall) {
                                ForEach(availableBallNames, id: \.self) { ball in
                                    Text(ballDisplayName(ball)).tag(ball)
                                }
                            }
                            if availableBallNames.isEmpty {
                                Text("背包里没有可用于捕捉的卡牌")
                                    .foregroundStyle(.secondary)
                            } else {
                                Button("投出\(ballDisplayName(effectiveSelectedBall))") {
                                    Task { await gameData.catchCurrentWildEncounter(ball: effectiveSelectedBall) }
                                }
                                .disabled(isWildActionBusy)
                            }
                        }
                    }
                }
                if let battle = gameData.currentWildBattle {
                    Section("PK 结果") {
                        QwishMetricRow(title: "结果", value: battleResultText(battle))
                        QwishMetricRow(title: "回合", value: String(battle.battle?.turns?.count ?? 0))
                        QwishMetricRow(title: "捕捉资格", value: battle.canCatch == true ? "已获得" : "未获得")
                        if battle.battle?.won == false {
                            Button("再战一次") {
                                Task { await gameData.retryCurrentWildBattle() }
                            }
                            .disabled(isWildActionBusy || retryRemaining(battle) <= 0)
                            Text("今日剩余 \(retryRemaining(battle)) / \(battle.retryStatus?.max ?? 3) 次")
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                Section("捕捉演示") {
                    QwishNativeAnimationStageView(
                        scene: .capture,
                        primaryCreatureId: currentWildCreatureId,
                        remoteAssetBaseURL: remoteAssetBaseURL
                    )
                        .frame(height: 154)
                }
                if gameData.isFindingWildEncounter {
                    Section {
                        ProgressView("正在寻找野生精灵")
                    }
                }
                if gameData.isCatchingWildEncounter {
                    Section {
                        ProgressView("正在投出卡牌")
                    }
                }
                if gameData.isChallengingWildEncounter {
                    Section {
                        ProgressView("正在 PK 挑战")
                    }
                }
                if gameData.isRetryingWildBattle {
                    Section {
                        ProgressView("正在消耗再战次数")
                    }
                }
                if let message = gameData.wildActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(message.contains("成功") || message.contains("发现") ? Color.secondary : Color.red)
                    }
                }
                QwishDataStateSection(isLoading: gameData.isLoading, errorMessage: gameData.errorMessage) {
                    Task { await gameData.refreshAll() }
                }
            }
            .navigationTitle(QwishNativeScreen.wild.title)
        }
    }

    private var availableBallNames: [String] {
        let names = (gameData.dashboard?.user.bag ?? [])
            .filter { item in
                (item.qty ?? 0) > 0 && ["poke-ball", "great-ball", "ultra-ball", "master-ball"].contains(item.name)
            }
            .map(\.name)
        return names
    }

    private var currentWildCreatureId: Int? {
        gameData.currentWildEncounter?.creature?.id ?? gameData.currentWildEncounter?.pokemon?.id
    }

    private var effectiveSelectedBall: String {
        availableBallNames.contains(selectedBall) ? selectedBall : (availableBallNames.first ?? selectedBall)
    }

    private var isWildActionBusy: Bool {
        gameData.isFindingWildEncounter
            || gameData.isCatchingWildEncounter
            || gameData.isChallengingWildEncounter
            || gameData.isRetryingWildBattle
    }

    private func wildEncounterName(_ encounter: QwishWildEncounterResponse) -> String {
        encounter.creature?.displayName
            ?? encounter.pokemon?.displayName
            ?? encounter.creature?.name
            ?? encounter.pokemon?.name
            ?? "野生精灵"
    }

    private func ballDisplayName(_ name: String) -> String {
        let item = gameData.dashboard?.user.bag?.first(where: { $0.name == name })
        return item?.displayName ?? name
    }

    private func battleResultText(_ response: QwishWildChallengeResponse) -> String {
        if response.fled == true { return "逃走" }
        if response.canCatch == true { return "胜利" }
        if response.battle?.won == false { return "失败" }
        return "已结算"
    }

    private func retryRemaining(_ response: QwishWildChallengeResponse) -> Int {
        response.retryStatus?.remaining ?? 0
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishGachaView: View {
    @ObservedObject private var gameData: QwishGameDashboardViewModel
    private let remoteAssetBaseURL: URL
    private let captureTarget: QwishNativeCaptureTarget?
    @State private var selectedPullCount = 1

    public init(
        gameData: QwishGameDashboardViewModel,
        remoteAssetBaseURL: URL,
        initialCaptureTarget: QwishNativeCaptureTarget? = nil
    ) {
        self.gameData = gameData
        self.remoteAssetBaseURL = remoteAssetBaseURL
        self.captureTarget = initialCaptureTarget
        _selectedPullCount = State(initialValue: initialCaptureTarget == .gachaTen ? 10 : 1)
    }

    public var body: some View {
        NavigationStack {
            List {
                QwishNativeCaptureReviewBanner(screen: .gacha, captureTarget: captureTarget)
                Section("星辉召唤") {
                    QwishNativeAnimationStageView(
                        scene: .gacha,
                        primaryCreatureId: gameData.lastGachaResults.first?.pokemon.id,
                        remoteAssetBaseURL: remoteAssetBaseURL
                    )
                        .frame(height: 154)
                    QwishMetricRow(title: "金币余额", value: String(gameData.gachaInfo?.coins ?? gameData.dashboard?.user.coins ?? 0))
                    Picker("召唤模式", selection: $selectedPullCount) {
                        Text("单抽").tag(1)
                        Text("十连").tag(10)
                    }
                    .pickerStyle(.segmented)
                    QwishMetricRow(title: "本次消耗", value: "\(selectedPullCost) 金币")
                    QwishMetricRow(title: "剩余预估", value: projectedCoinsText)
                    Button(primaryGachaButtonTitle) {
                        Task { await gameData.pullGacha(count: selectedPullCount) }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(gameData.isGachaPulling || !canPullSelected)
                    if !canPullSelected {
                        Text("金币不足，请先前往商城购买金币包。")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                Section("候选池") {
                    QwishMetricRow(title: "候选数量", value: String(gameData.gachaInfo?.pool ?? 0))
                    QwishMetricRow(title: "抽取范围", value: "未进化原创精灵")
                    Text("稀有度越高概率越低；抽取结果、金币扣减和背包写入都以服务端返回为准。")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Section("概率公示") {
                    ForEach(rarityDisclosureRows, id: \.key) { row in
                        QwishMetricRow(title: row.label, value: rarityProbabilityText(for: row.key))
                    }
                    Text(QwishNativeLaunchReviewCopy.gachaProbabilityDisclosure)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if !gameData.lastGachaResults.isEmpty {
                    Section("最近获得") {
                        QwishMetricRow(title: "本轮结果", value: gachaResultSummaryText)
                        ForEach(Array(gameData.lastGachaResults.enumerated()), id: \.offset) { index, result in
                            QwishMetricRow(
                                title: "#\(index + 1) \(gachaResultName(result))",
                                value: resultRarityText(result)
                            )
                        }
                    }
                }
                if gameData.isGachaPulling {
                    Section {
                        ProgressView("星辉召唤中")
                    }
                }
                if let message = gameData.gachaActionMessage {
                    Section {
                        Text(message)
                            .foregroundStyle(message.contains("完成") ? Color.secondary : Color.red)
                    }
                }
                QwishDataStateSection(isLoading: gameData.isLoading, errorMessage: gameData.errorMessage) {
                    Task { await gameData.refreshAll() }
                }
            }
            .navigationTitle(QwishNativeScreen.gacha.title)
        }
    }

    private var canPullSingle: Bool {
        let coins = gameData.gachaInfo?.coins ?? gameData.dashboard?.user.coins ?? 0
        return coins >= (gameData.gachaInfo?.singleCost ?? 1)
    }

    private var canPullTen: Bool {
        let coins = gameData.gachaInfo?.coins ?? gameData.dashboard?.user.coins ?? 0
        return coins >= (gameData.gachaInfo?.tenCost ?? 9)
    }

    private var selectedPullCost: Int {
        selectedPullCount == 10 ? (gameData.gachaInfo?.tenCost ?? 9) : (gameData.gachaInfo?.singleCost ?? 1)
    }

    private var currentCoins: Int {
        gameData.gachaInfo?.coins ?? gameData.dashboard?.user.coins ?? 0
    }

    private var canPullSelected: Bool {
        selectedPullCount == 10 ? canPullTen : canPullSingle
    }

    private var projectedCoinsText: String {
        let remaining = currentCoins - selectedPullCost
        return remaining >= 0 ? "\(remaining) 金币" : "差 \(abs(remaining)) 金币"
    }

    private var primaryGachaButtonTitle: String {
        selectedPullCount == 10 ? "十连召唤" : "召唤一次"
    }

    private var rarityDisclosureRows: [(key: String, label: String)] {
        [
            ("common", "普通"),
            ("uncommon", "精良"),
            ("rare", "稀有"),
            ("epic", "史诗"),
            ("legendary", "传说"),
        ]
    }

    private func rarityProbabilityText(for key: String) -> String {
        let fallback: [String: Double] = [
            "common": 60,
            "uncommon": 25,
            "rare": 10,
            "epic": 4,
            "legendary": 1,
        ]
        let weights = gameData.gachaInfo?.rarityWeight ?? fallback
        let total = rarityDisclosureRows.reduce(0.0) { sum, row in
            sum + max(0, weights[row.key] ?? 0)
        }
        guard total > 0 else { return "-" }
        let percentage = max(0, weights[key] ?? 0) / total * 100
        let rounded = (percentage * 10).rounded() / 10
        if rounded == rounded.rounded() {
            return "\(Int(rounded))%"
        }
        return String(format: "%.1f%%", rounded)
    }

    private var gachaResultSummaryText: String {
        let count = gameData.lastGachaResults.count
        let rareCount = gameData.lastGachaResults.filter { ["rare", "epic", "legendary"].contains($0.rarity) }.count
        if rareCount > 0 {
            return "\(count) 只，含稀有以上 \(rareCount)"
        }
        return "\(count) 只"
    }

    private func gachaResultName(_ result: QwishGachaPullResult) -> String {
        result.pokemon.displayName ?? "精灵 \(result.pokemon.id)"
    }

    private func resultRarityText(_ result: QwishGachaPullResult) -> String {
        if let rarity = result.pokemon.rarity, rarity != result.rarity {
            return "\(result.rarity) / \(rarity)"
        }
        return result.rarity
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishShopView: View {
    @ObservedObject private var gameData: QwishGameDashboardViewModel
    @ObservedObject private var storeKit: QwishStoreKitViewModel
    private let captureTarget: QwishNativeCaptureTarget?
    @State private var selectedShopCategory = QwishShopCategory.membership

    public init(
        gameData: QwishGameDashboardViewModel,
        storeKit: QwishStoreKitViewModel,
        initialCaptureTarget: QwishNativeCaptureTarget? = nil
    ) {
        self.gameData = gameData
        self.storeKit = storeKit
        self.captureTarget = initialCaptureTarget
        _selectedShopCategory = State(initialValue: QwishShopCategory(captureTarget: initialCaptureTarget))
    }

    public var body: some View {
        NavigationStack {
            List {
                QwishNativeCaptureReviewBanner(screen: .shop, captureTarget: captureTarget)
                Section("数字商品") {
                    QwishMetricRow(title: "会员", value: "V1 / V2 / V3")
                    QwishMetricRow(title: "金币包", value: "100 金币")
                    QwishMetricRow(title: "星辉套装", value: "\(gameData.starShop?.sets.count ?? 0) 套")
                }
                Section("购买入口") {
                    Picker("商品类型", selection: $selectedShopCategory) {
                        ForEach(QwishShopCategory.allCases) { category in
                            Text(category.title).tag(category)
                        }
                    }
                    .pickerStyle(.segmented)
                    QwishMetricRow(title: "商品状态", value: storeKitProductStatusText)
                }
                QwishStoreKitProductsSection(
                    storeKit: storeKit,
                    productIDs: storeKitProductIDs,
                    category: selectedShopCategory
                )
                Section("购买说明") {
                    QwishMetricRow(title: "实际价格", value: QwishNativeLaunchReviewCopy.appStorePriceSource)
                    QwishMetricRow(title: "支付方式", value: "Apple In-App Purchase")
                    QwishMetricRow(title: "到账", value: QwishNativeLaunchReviewCopy.backendAppleIapFulfillment)
                }
                if selectedShopCategory == .membership {
                    Section("会员权益") {
                        QwishMetricRow(title: "免费", value: "知识天梯 10 题/日")
                        QwishMetricRow(title: "V1 青铜", value: "知识天梯 50 题/日")
                        QwishMetricRow(title: "V2 白银", value: "知识天梯 100 题/日")
                        QwishMetricRow(title: "V3 黄金", value: "知识天梯 300 题/日")
                        Text(QwishNativeLaunchReviewCopy.membershipFulfillment)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                if selectedShopCategory == .coins {
                    Section("金币与道具") {
                        QwishMetricRow(title: "金币用途", value: "抽卡、训练道具")
                        QwishMetricRow(title: "改名卡", value: "修改昵称")
                        Text(QwishNativeLaunchReviewCopy.appleIapFulfillment)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                if selectedShopCategory == .starShop {
                    Section("商城套装") {
                        ForEach(gameData.starShop?.sets ?? []) { set in
                            let kind = QwishAppleIAPOrderKind.starShopSet(setId: set.setId)
                            VStack(alignment: .leading, spacing: 8) {
                                QwishMetricRow(title: set.displayName ?? set.name ?? set.setId, value: set.rarity ?? "-")
                                Button("购买套装") {
                                    Task { await storeKit.purchase(kind: kind) }
                                }
                                .disabled(storeKit.isPurchasing || storeKit.product(for: kind) == nil)
                                Text(storeKit.product(for: kind)?.displayPrice ?? "暂不可购买")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                Section("购买须知") {
                    Text(QwishNativeLaunchReviewCopy.appleIapOnly)
                }
                Section("未成年人充值限制") {
                    QwishMetricRow(title: QwishNativeLaunchReviewCopy.minorUnder8Title, value: QwishNativeLaunchReviewCopy.minorUnder8Limit)
                    QwishMetricRow(title: QwishNativeLaunchReviewCopy.minor8To16Title, value: QwishNativeLaunchReviewCopy.minor8To16Limit)
                    QwishMetricRow(title: QwishNativeLaunchReviewCopy.minor16To18Title, value: QwishNativeLaunchReviewCopy.minor16To18Limit)
                    Text(QwishNativeLaunchReviewCopy.minorRefundNote)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                QwishDataStateSection(isLoading: gameData.isLoading, errorMessage: gameData.errorMessage) {
                    Task { await gameData.refreshAll() }
                }
            }
            .navigationTitle(QwishNativeScreen.shop.title)
            .task {
                await storeKit.loadProducts(productIDs: storeKitProductIDs)
            }
        }
    }

    private var storeKitProductIDs: [String] {
        let setProductIDs = (gameData.starShop?.sets ?? [])
            .map { QwishAppleIAPOrderKind.starShopSet(setId: $0.setId).productID }
        return Array(Set(QwishIAPProductID.requiredLaunchProductIDs + setProductIDs)).sorted()
    }

    private var storeKitProductStatusText: String {
        storeKit.products.isEmpty ? "待加载 App Store 商品" : "已加载 \(storeKit.products.count) 个"
    }
}

private enum QwishShopCategory: String, CaseIterable, Identifiable {
    case membership
    case coins
    case starShop

    var id: String { rawValue }

    var title: String {
        switch self {
        case .membership: return "会员"
        case .coins: return "金币道具"
        case .starShop: return "套装"
        }
    }

    var reviewFocus: String {
        switch self {
        case .membership: return "天梯权益"
        case .coins: return "金币与改名卡"
        case .starShop: return "星辉套装"
        }
    }

    init(captureTarget: QwishNativeCaptureTarget?) {
        switch captureTarget {
        case .shopCoins:
            self = .coins
        case .shopStarshop:
            self = .starShop
        default:
            self = .membership
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishProfileView: View {
    private let apiConfiguration: QwishAPIConfiguration
    @ObservedObject private var session: QwishSessionViewModel
    private let user: QwishUser?
    private let captureTarget: QwishNativeCaptureTarget?
    private let onLogout: () async -> Void
    @State private var feedbackText = ""

    public init(
        apiConfiguration: QwishAPIConfiguration,
        session: QwishSessionViewModel,
        user: QwishUser? = nil,
        captureTarget: QwishNativeCaptureTarget? = nil,
        onLogout: @escaping () async -> Void = {}
    ) {
        self.apiConfiguration = apiConfiguration
        self.session = session
        self.user = user
        self.captureTarget = captureTarget
        self.onLogout = onLogout
    }

    public var body: some View {
        NavigationStack {
            List {
                QwishNativeCaptureReviewBanner(screen: .profile, captureTarget: captureTarget)
                Section("账号") {
                    QwishMetricRow(title: "昵称", value: user?.username ?? "-")
                    QwishMetricRow(title: "金币", value: String(user?.coins ?? 0))
                    QwishMetricRow(title: "会员", value: membershipStatusText)
                }
                Section("合规入口") {
                    NavigationLink("隐私政策", value: QwishLegalDocument.privacy)
                    NavigationLink("用户协议", value: QwishLegalDocument.terms)
                    NavigationLink("未成年人保护", value: QwishLegalDocument.minorProtection)
                    QwishMetricRow(title: "删除状态", value: session.deleteAccountStatus?.status ?? "active")
                    if let scheduled = session.deleteAccountStatus?.deleteScheduledPurgeAt {
                        QwishMetricRow(title: "清除日期", value: scheduled)
                    }
                    if let message = session.deleteAccountMessage {
                        Text(message)
                            .foregroundStyle(.secondary)
                    }
                    Button("申请删除账号", role: .destructive) {
                        Task { await session.requestDeleteAccount(reason: "iOS in-app account deletion") }
                    }
                    .disabled(session.isLoading || session.deleteAccountStatus?.status == "delete_requested")
                    Button("撤销删除请求") {
                        Task { await session.cancelDeleteAccount() }
                    }
                    .disabled(session.isLoading || session.deleteAccountStatus?.status != "delete_requested")
                }
                Section("用户反馈") {
                    QwishMetricRow(
                        title: "今日剩余",
                        value: "\(session.feedbackTodayRemaining ?? 0)/\(session.feedbackDailyLimit ?? 2)"
                    )
                    TextEditor(text: $feedbackText)
                        .frame(minHeight: 88)
                    HStack {
                        Button("刷新反馈") {
                            Task { await session.refreshFeedbacks() }
                        }
                        .disabled(session.isLoadingFeedback || session.isSubmittingFeedback)
                        Button("提交反馈") {
                            let content = feedbackText
                            feedbackText = ""
                            Task { await session.submitFeedback(content) }
                        }
                        .disabled(
                            session.isLoadingFeedback
                                || session.isSubmittingFeedback
                                || feedbackText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                                || (session.feedbackTodayRemaining ?? 0) <= 0
                        )
                    }
                    if session.isLoadingFeedback {
                        ProgressView("正在加载反馈")
                    }
                    if session.isSubmittingFeedback {
                        ProgressView("正在提交反馈")
                    }
                    if let message = session.feedbackMessage {
                        Text(message)
                            .foregroundStyle(message.contains("已提交") ? Color.secondary : Color.red)
                    }
                    ForEach(session.feedbacks.prefix(3)) { feedback in
                        VStack(alignment: .leading, spacing: 6) {
                            QwishMetricRow(title: feedbackStatusText(feedback.status), value: feedback.createdAt ?? "-")
                            Text(feedback.content)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(3)
                            if let reply = feedback.adminReply, !reply.isEmpty {
                                Text("管理员回复：\(reply)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(3)
                            }
                        }
                    }
                }
                Section("支持与诊断") {
                    Button("发送诊断信息") {
                        Task { await session.reportNativeDiagnostics() }
                    }
                    .disabled(session.isReportingDiagnostics)
                    if session.isReportingDiagnostics {
                        ProgressView("正在发送诊断信息")
                    }
                    if let message = session.diagnosticsMessage {
                        Text(message)
                            .foregroundStyle(message.contains("已上报") ? Color.secondary : Color.red)
                    }
                }
                Section {
                    Button("退出登录", role: .destructive) {
                        Task { await onLogout() }
                    }
                }
            }
            .navigationTitle(QwishNativeScreen.profile.title)
            .navigationDestination(for: QwishLegalDocument.self) { document in
                QwishLegalDocumentView(document: document, baseURL: apiConfiguration.baseURL)
            }
        }
    }

    private func feedbackStatusText(_ status: String?) -> String {
        switch status {
        case "replied": return "已回复"
        case "read": return "已读"
        case "unread": return "未读"
        default: return status ?? "-"
        }
    }

    private var membershipStatusText: String {
        switch user?.membership?.tier.lowercased() {
        case "v1": return "V1 青铜"
        case "v2": return "V2 白银"
        case "v3": return "V3 黄金"
        default: return "免费"
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
private enum QwishLegalDocument: String, Hashable {
    case privacy
    case terms
    case minorProtection

    var title: String {
        switch self {
        case .privacy: return "隐私政策"
        case .terms: return "用户协议"
        case .minorProtection: return "未成年人保护"
        }
    }

    var sections: [(String, [String])] {
        switch self {
        case .privacy:
            return [
                ("数据使用", [
                    "Qwish 仅为账号、学习进度、宠物资产、购买发货、客服反馈和安全诊断处理必要数据。",
                    "登录凭据由系统安全存储，不会在界面或诊断信息中展示密码和完整令牌。",
                    "诊断上报只用于排查崩溃、卡顿和页面异常，可在后台与用户反馈交叉确认。"
                ]),
                ("用户权利", [
                    "用户可在本页发起账号删除请求，30 天保留期内可撤销。",
                    "完整隐私政策可通过本页下方的正式服务链接查阅。"
                ])
            ]
        case .terms:
            return [
                ("服务范围", [
                    "Qwish 提供学习训练、宠物收集、野外探索、抽卡、商城和社交协作等数字服务。",
                    "学习结果、奖励、背包、宠物和订单以服务端记录为准。"
                ]),
                ("使用规则", [
                    "用户不得利用漏洞刷取金币、道具、抽卡结果或破坏他人账号资产。",
                    "数字商品在 iOS 端通过 Apple In-App Purchase 完成购买、恢复和发货校验。",
                    "退款申请由 Apple 按平台规则和适用法律处理；Qwish 会依据 Apple 的退款、撤销或退款撤回通知同步对应权益。"
                ])
            ]
        case .minorProtection:
            return [
                ("保护原则", [
                    "Qwish 面向未成年人时优先保护学习体验、消费安全和社交安全。",
                    "站内反馈和诊断入口用于处理问题，不鼓励未成年人公开暴露个人敏感信息。"
                ]),
                ("消费与监护", [
                    "会员、金币包、改名卡和星辉套装等数字商品须走 Apple IAP 合规流程。",
                    "家长可联系支持团队核对异常消费，并通过 Apple 提供的退款渠道提交平台订单申请。"
                ])
            ]
        }
    }

    var externalPath: String? {
        switch self {
        case .privacy: return "privacy"
        case .terms: return "terms"
        case .minorProtection: return nil
        }
    }

    var externalLinkTitle: String? {
        switch self {
        case .privacy: return "打开完整隐私政策"
        case .terms: return "打开完整用户协议"
        case .minorProtection: return nil
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
private struct QwishLegalDocumentView: View {
    let document: QwishLegalDocument
    let baseURL: URL

    private var externalURL: URL? {
        guard let path = document.externalPath else { return nil }
        return URL(string: "/\(path)", relativeTo: baseURL)?.absoluteURL
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                ForEach(Array(document.sections.enumerated()), id: \.offset) { _, section in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(section.0)
                            .font(.headline)
                        ForEach(section.1, id: \.self) { paragraph in
                            Text(paragraph)
                                .font(.body)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                if let externalURL, let linkTitle = document.externalLinkTitle {
                    Link(destination: externalURL) {
                        Label(linkTitle, systemImage: "arrow.up.right.square")
                    }
                    .buttonStyle(.bordered)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
        }
        .navigationTitle(document.title)
    }
}

@available(iOS 16.0, macOS 13.0, *)
private struct QwishNativeCaptureReviewBanner: View {
    let screen: QwishNativeScreen
    let captureTarget: QwishNativeCaptureTarget?

    var body: some View {
        if let captureTarget, captureTarget.sourceScreen == screen {
            Section("原生截图审核") {
                QwishMetricRow(title: "目标", value: captureTarget.rawValue)
                QwishMetricRow(title: "渲染", value: "SwiftUI 原生视图")
                QwishMetricRow(title: "WebView", value: "未使用")
                Text(captureTarget.reviewFocus)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                if screen == .wild {
                    Text(QwishNativeLaunchReviewCopy.zodiacWildCaptureRule)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if screen == .gacha {
                    Text(QwishNativeLaunchReviewCopy.gachaProbabilityDisclosure)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if screen == .shop {
                    Text(QwishNativeLaunchReviewCopy.appleIapOnly)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
private struct QwishMetricRow: View {
    let title: String
    let value: String

    var body: some View {
        HStack {
            Text(title)
            Spacer()
            Text(value)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.trailing)
                .lineLimit(2)
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
private struct QwishDataStateSection: View {
    let isLoading: Bool
    let errorMessage: String?
    let retry: () -> Void

    var body: some View {
        Section {
            if isLoading {
                ProgressView()
            }
            if let errorMessage {
                Text(errorMessage)
                    .foregroundStyle(.red)
            }
            Button("刷新") {
                retry()
            }
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
private struct QwishStoreKitProductsSection: View {
    @ObservedObject var storeKit: QwishStoreKitViewModel
    let productIDs: [String]
    let category: QwishShopCategory

    var body: some View {
        Section("App Store 商品") {
            Button("重新加载商品") {
                Task { await storeKit.loadProducts(productIDs: productIDs) }
            }
            .disabled(storeKit.isLoading || storeKit.isPurchasing)
            Button("恢复购买") {
                Task { await storeKit.restorePurchases() }
            }
            .disabled(storeKit.isLoading || storeKit.isPurchasing)
            if category == .membership {
                QwishIAPActionRow(title: "V1 会员", kind: .membership(tier: "v1", months: 1), storeKit: storeKit)
                QwishIAPActionRow(title: "V2 会员", kind: .membership(tier: "v2", months: 1), storeKit: storeKit)
                QwishIAPActionRow(title: "V3 会员", kind: .membership(tier: "v3", months: 1), storeKit: storeKit)
            }
            if category == .coins {
                QwishIAPActionRow(title: "金币包 100", kind: .coinPack(quantity: 100), storeKit: storeKit)
                QwishIAPActionRow(title: "改名卡", kind: .renameCard, storeKit: storeKit)
            }
            if category == .starShop {
                Text("星辉套装在下方列表展示，价格同样来自 App Store 商品。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if storeKit.isLoading || storeKit.isPurchasing {
                ProgressView()
            }
            if let status = storeKit.statusMessage {
                Text(status)
                    .foregroundStyle(.secondary)
            }
            if let error = storeKit.errorMessage {
                Text(error)
                    .foregroundStyle(.red)
            }
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
private struct QwishIAPActionRow: View {
    let title: String
    let kind: QwishAppleIAPOrderKind
    @ObservedObject var storeKit: QwishStoreKitViewModel

    var body: some View {
        HStack(alignment: .center) {
            VStack(alignment: .leading) {
                Text(title)
                Text(storeKit.product(for: kind)?.displayPrice ?? "暂不可购买")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Button("购买") {
                Task { await storeKit.purchase(kind: kind) }
            }
            .disabled(storeKit.isPurchasing || storeKit.product(for: kind) == nil)
        }
    }
}
