import Foundation
import QwishCore

public protocol QwishGameDataProviding {
    func dashboard() async throws -> QwishGameDashboard?
    func wildState() async throws -> QwishWildStateResponse
    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse
    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse
    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse
    func retryWildBattle() async throws -> QwishWildRetryResponse
    func learningPath() async throws -> QwishLearningPathResponse
    func startPathChallenge(nodeId: String, instanceId: String?) async throws -> QwishPathChallengeStartResponse
    func answerPathChallenge(nodeId: String, answer: String) async throws -> QwishPathChallengeAnswerResponse
    func knowledgeLadderStatus() async throws -> QwishKnowledgeLadderStatusResponse
    func nextKnowledgeLadderQuestion(subject: String) async throws -> QwishKnowledgeLadderQuestionResponse
    func answerKnowledgeLadderQuestion(questionId: String, choice: String, fingerprint: String?, answerToken: String?) async throws -> QwishKnowledgeLadderAnswerResponse
    func wrongBook() async throws -> QwishWrongBookResponse
    func retryWrongBookItem(id: String?, index: Int?, instanceId: String?) async throws -> QwishWrongBookRetryResponse
    func answerLesson(answer: String) async throws -> QwishLessonAnswerResponse
    func dailyStatus() async throws -> QwishDailyStatusResponse
    func dungeons() async throws -> QwishDungeonsResponse
    func startDungeon(dungeonId: String, instanceId: String?) async throws -> QwishDungeonStartResponse
    func coopDungeonSessions() async throws -> QwishCoopDungeonSessionsResponse
    func inviteCoopDungeon(friendUserId: Int, dungeonId: String, expiresInMinutes: Int?) async throws -> QwishCoopDungeonSessionResponse
    func coopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse
    func joinCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse
    func cancelCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse
    func startCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse
    func submitCoopDungeonResult(sessionId: String, correct: Int, total: Int, petInstanceId: String?) async throws -> QwishCoopDungeonResultResponse
    func startLesson(subject: String, difficulty: Int, count: Int, instanceId: String?) async throws -> QwishLessonStartResponse
    func claimDailyReward() async throws -> QwishDailyClaimResponse
    func gachaInfo() async throws -> QwishGachaInfoResponse
    func pullGacha(count: Int) async throws -> QwishGachaPullResponse
    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse
    func starShopProducts() async throws -> QwishStarShopProductsResponse
    func friends() async throws -> QwishFriendsResponse
    func searchUsers(query: String) async throws -> QwishUserSearchResponse
    func requestFriend(targetUserId: Int) async throws -> QwishFriendRequestResponse
    func acceptFriendRequest(id: Int) async throws -> QwishFriendActionResponse
    func rejectFriendRequest(id: Int) async throws -> QwishFriendActionResponse
    func deleteFriend(userId: Int) async throws -> QwishFriendActionResponse
    func friendPokemon(userId: Int) async throws -> QwishFriendPokemonResponse
    func privateMessages(friendUserId: Int) async throws -> QwishPrivateMessagesResponse
    func sendPrivateMessage(toUserId: Int, content: String) async throws -> QwishPrivateMessageSendResponse
    func pokedex() async throws -> [QwishPokemonSummary]
    func pokedexView() async throws -> QwishPokedexResponse
}

extension QwishGameService: QwishGameDataProviding {}

public extension QwishGameDataProviding {
    func pokedexView() async throws -> QwishPokedexResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 1, userInfo: [NSLocalizedDescriptionKey: "pokedex view unavailable"])
    }

    func wrongBook() async throws -> QwishWrongBookResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 2, userInfo: [NSLocalizedDescriptionKey: "wrong book unavailable"])
    }

    func retryWrongBookItem(id: String?, index: Int?, instanceId: String?) async throws -> QwishWrongBookRetryResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 3, userInfo: [NSLocalizedDescriptionKey: "wrong book retry unavailable"])
    }

    func answerLesson(answer: String) async throws -> QwishLessonAnswerResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 4, userInfo: [NSLocalizedDescriptionKey: "lesson answer unavailable"])
    }

    func knowledgeLadderStatus() async throws -> QwishKnowledgeLadderStatusResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 10, userInfo: [NSLocalizedDescriptionKey: "knowledge ladder unavailable"])
    }

    func nextKnowledgeLadderQuestion(subject: String) async throws -> QwishKnowledgeLadderQuestionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 11, userInfo: [NSLocalizedDescriptionKey: "knowledge ladder question unavailable"])
    }

    func answerKnowledgeLadderQuestion(
        questionId: String,
        choice: String,
        fingerprint: String?,
        answerToken: String?
    ) async throws -> QwishKnowledgeLadderAnswerResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 12, userInfo: [NSLocalizedDescriptionKey: "knowledge ladder answer unavailable"])
    }

    func dailyStatus() async throws -> QwishDailyStatusResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 5, userInfo: [NSLocalizedDescriptionKey: "daily status unavailable"])
    }

    func dungeons() async throws -> QwishDungeonsResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 8, userInfo: [NSLocalizedDescriptionKey: "dungeons unavailable"])
    }

    func startDungeon(dungeonId: String, instanceId: String?) async throws -> QwishDungeonStartResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 9, userInfo: [NSLocalizedDescriptionKey: "dungeon start unavailable"])
    }

    func coopDungeonSessions() async throws -> QwishCoopDungeonSessionsResponse {
        QwishCoopDungeonSessionsResponse(sessions: [])
    }

    func inviteCoopDungeon(friendUserId: Int, dungeonId: String, expiresInMinutes: Int?) async throws -> QwishCoopDungeonSessionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 41, userInfo: [NSLocalizedDescriptionKey: "coop invite unavailable"])
    }

    func coopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 42, userInfo: [NSLocalizedDescriptionKey: "coop session unavailable"])
    }

    func joinCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 43, userInfo: [NSLocalizedDescriptionKey: "coop join unavailable"])
    }

    func cancelCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 44, userInfo: [NSLocalizedDescriptionKey: "coop cancel unavailable"])
    }

    func startCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 45, userInfo: [NSLocalizedDescriptionKey: "coop start unavailable"])
    }

    func submitCoopDungeonResult(sessionId: String, correct: Int, total: Int, petInstanceId: String?) async throws -> QwishCoopDungeonResultResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 46, userInfo: [NSLocalizedDescriptionKey: "coop result unavailable"])
    }

    func startLesson(subject: String, difficulty: Int, count: Int, instanceId: String?) async throws -> QwishLessonStartResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 6, userInfo: [NSLocalizedDescriptionKey: "lesson start unavailable"])
    }

    func claimDailyReward() async throws -> QwishDailyClaimResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 7, userInfo: [NSLocalizedDescriptionKey: "daily claim unavailable"])
    }

    func friends() async throws -> QwishFriendsResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 30, userInfo: [NSLocalizedDescriptionKey: "friends unavailable"])
    }

    func searchUsers(query: String) async throws -> QwishUserSearchResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 31, userInfo: [NSLocalizedDescriptionKey: "user search unavailable"])
    }

    func requestFriend(targetUserId: Int) async throws -> QwishFriendRequestResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 32, userInfo: [NSLocalizedDescriptionKey: "friend request unavailable"])
    }

    func acceptFriendRequest(id: Int) async throws -> QwishFriendActionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 33, userInfo: [NSLocalizedDescriptionKey: "friend accept unavailable"])
    }

    func rejectFriendRequest(id: Int) async throws -> QwishFriendActionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 34, userInfo: [NSLocalizedDescriptionKey: "friend reject unavailable"])
    }

    func deleteFriend(userId: Int) async throws -> QwishFriendActionResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 35, userInfo: [NSLocalizedDescriptionKey: "friend delete unavailable"])
    }

    func friendPokemon(userId: Int) async throws -> QwishFriendPokemonResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 36, userInfo: [NSLocalizedDescriptionKey: "friend pokemon unavailable"])
    }

    func privateMessages(friendUserId: Int) async throws -> QwishPrivateMessagesResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 37, userInfo: [NSLocalizedDescriptionKey: "private messages unavailable"])
    }

    func sendPrivateMessage(toUserId: Int, content: String) async throws -> QwishPrivateMessageSendResponse {
        throw NSError(domain: "QwishGameDataProviding", code: 38, userInfo: [NSLocalizedDescriptionKey: "private message send unavailable"])
    }
}

public struct QwishGameLoadFailure: Equatable, Identifiable {
    public let id: String
    public let title: String
    public let message: String
}

@MainActor
public final class QwishGameDashboardViewModel: ObservableObject {
    private let gameService: any QwishGameDataProviding

    @Published public private(set) var dashboard: QwishGameDashboard?
    @Published public private(set) var wildState: QwishWildStateResponse?
    @Published public private(set) var currentWildEncounter: QwishWildEncounterResponse?
    @Published public private(set) var currentWildBattle: QwishWildChallengeResponse?
    @Published public private(set) var learningPath: QwishLearningPath?
    @Published public private(set) var currentPathChallenge: QwishPathChallengeStartResponse?
    @Published public private(set) var lastPathAnswer: QwishPathChallengeAnswerResponse?
    @Published public private(set) var knowledgeLadderStatus: QwishKnowledgeLadderStatusResponse?
    @Published public private(set) var currentKnowledgeLadderQuestion: QwishKnowledgeLadderQuestionResponse?
    @Published public private(set) var lastKnowledgeLadderAnswer: QwishKnowledgeLadderAnswerResponse?
    @Published public private(set) var selectedKnowledgeLadderSubject: String?
    @Published public private(set) var wrongBook: [QwishWrongBookItem] = []
    @Published public private(set) var currentWrongBookRetry: QwishWrongBookRetryResponse?
    @Published public private(set) var lastLessonAnswer: QwishLessonAnswerResponse?
    @Published public private(set) var dailyStatus: QwishDailyStatus?
    @Published public private(set) var dungeons: [QwishDungeon] = []
    @Published public private(set) var coopSessions: [QwishCoopDungeonSession] = []
    @Published public private(set) var lastCoopReward: QwishCoopDungeonReward?
    @Published public private(set) var currentDungeonLesson: QwishDungeonStartResponse?
    @Published public private(set) var currentDailyLesson: QwishLessonStartResponse?
    @Published public private(set) var gachaInfo: QwishGachaInfoResponse?
    @Published public private(set) var starShop: QwishStarShopProductsResponse?
    @Published public private(set) var friends: [QwishFriendship] = []
    @Published public private(set) var pendingFriends: [QwishFriendship] = []
    @Published public private(set) var friendSearchResults: [QwishPublicUserLite] = []
    @Published public private(set) var selectedFriend: QwishFriendship?
    @Published public private(set) var selectedFriendPokemon: [QwishFriendPet] = []
    @Published public private(set) var privateMessages: [QwishPrivateMessage] = []
    @Published public private(set) var pokedex: [QwishPokemonSummary] = []
    @Published public private(set) var pokedexView: QwishPokedexResponse?
    @Published public private(set) var isLoading = false
    @Published public private(set) var isFindingWildEncounter = false
    @Published public private(set) var isCatchingWildEncounter = false
    @Published public private(set) var isChallengingWildEncounter = false
    @Published public private(set) var isRetryingWildBattle = false
    @Published public private(set) var isStartingPathChallenge = false
    @Published public private(set) var isAnsweringPathChallenge = false
    @Published public private(set) var isLoadingKnowledgeLadder = false
    @Published public private(set) var isStartingKnowledgeLadderQuestion = false
    @Published public private(set) var isAnsweringKnowledgeLadder = false
    @Published public private(set) var isStartingWrongBookRetry = false
    @Published public private(set) var isAnsweringLesson = false
    @Published public private(set) var isStartingDailyLesson = false
    @Published public private(set) var isStartingDungeon = false
    @Published public private(set) var isLoadingCoopSessions = false
    @Published public private(set) var isCreatingCoopSession = false
    @Published public private(set) var isUpdatingCoopSession = false
    @Published public private(set) var isSubmittingCoopResult = false
    @Published public private(set) var isClaimingDailyReward = false
    @Published public private(set) var isGachaPulling = false
    @Published public private(set) var isSettingActivePet = false
    @Published public private(set) var isLoadingFriends = false
    @Published public private(set) var isSearchingUsers = false
    @Published public private(set) var isSendingFriendRequest = false
    @Published public private(set) var isLoadingFriendPokemon = false
    @Published public private(set) var isLoadingPrivateMessages = false
    @Published public private(set) var isSendingPrivateMessage = false
    @Published public private(set) var errorMessage: String?
    @Published public private(set) var wildActionMessage: String?
    @Published public private(set) var pathActionMessage: String?
    @Published public private(set) var knowledgeLadderActionMessage: String?
    @Published public private(set) var wrongBookActionMessage: String?
    @Published public private(set) var dailyActionMessage: String?
    @Published public private(set) var dungeonActionMessage: String?
    @Published public private(set) var coopActionMessage: String?
    @Published public private(set) var gachaActionMessage: String?
    @Published public private(set) var activePetActionMessage: String?
    @Published public private(set) var socialActionMessage: String?
    @Published public private(set) var lastGachaResults: [QwishGachaPullResult] = []
    @Published public private(set) var loadFailures: [QwishGameLoadFailure] = []

    public init(gameService: any QwishGameDataProviding) {
        self.gameService = gameService
    }

    public func refreshAll() async {
        isLoading = true
        errorMessage = nil
        loadFailures = []

        async let dashboardResult = load(id: "dashboard", title: "首页") {
            try await gameService.dashboard()
        }
        async let wildResult = load(id: "wild", title: "野外") {
            try await gameService.wildState()
        }
        async let learningPathResult = load(id: "learningPath", title: "学习路径") {
            try await gameService.learningPath()
        }
        async let wrongBookResult = load(id: "wrongBook", title: "错题本") {
            try await gameService.wrongBook()
        }
        async let dailyResult = load(id: "daily", title: "每日任务") {
            try await gameService.dailyStatus()
        }
        async let dungeonsResult = load(id: "dungeons", title: "学习副本") {
            try await gameService.dungeons()
        }
        async let coopSessionsResult = load(id: "coopSessions", title: "共同副本") {
            try await gameService.coopDungeonSessions()
        }
        async let gachaResult = load(id: "gacha", title: "抽卡") {
            try await gameService.gachaInfo()
        }
        async let starShopResult = load(id: "starShop", title: "商城") {
            try await gameService.starShopProducts()
        }
        async let pokedexResult = load(id: "pokedex", title: "图鉴") {
            try await gameService.pokedex()
        }
        async let pokedexViewResult = load(id: "pokedexView", title: "图鉴进度") {
            try await gameService.pokedexView()
        }

        let dashboardLoaded = await dashboardResult
        let wildLoaded = await wildResult
        let learningPathLoaded = await learningPathResult
        let wrongBookLoaded = await wrongBookResult
        let dailyLoaded = await dailyResult
        let dungeonsLoaded = await dungeonsResult
        let coopSessionsLoaded = await coopSessionsResult
        let gachaLoaded = await gachaResult
        let starShopLoaded = await starShopResult
        let pokedexLoaded = await pokedexResult
        let pokedexViewLoaded = await pokedexViewResult

        if dashboardLoaded.failure == nil { dashboard = dashboardLoaded.value.flatMap { $0 } }
        if let value = wildLoaded.value { wildState = value }
        if let value = learningPathLoaded.value { learningPath = value.path }
        if let value = wrongBookLoaded.value { wrongBook = value.wrongBook }
        if let value = dailyLoaded.value { dailyStatus = value.daily }
        if let value = dungeonsLoaded.value { dungeons = value.dungeons }
        if let value = coopSessionsLoaded.value { coopSessions = value.sessions }
        if let value = gachaLoaded.value { gachaInfo = value }
        if let value = starShopLoaded.value { starShop = value }
        if let value = pokedexLoaded.value { pokedex = value }
        if let value = pokedexViewLoaded.value { pokedexView = value }

        loadFailures = [
            dashboardLoaded.failure,
            wildLoaded.failure,
            learningPathLoaded.failure,
            wrongBookLoaded.failure,
            dailyLoaded.failure,
            dungeonsLoaded.failure,
            coopSessionsLoaded.failure,
            gachaLoaded.failure,
            starShopLoaded.failure,
            pokedexLoaded.failure,
            pokedexViewLoaded.failure,
        ].compactMap { $0 }
        errorMessage = loadFailures.isEmpty
            ? nil
            : loadFailures.map { "\($0.title)：\($0.message)" }.joined(separator: "\n")
        isLoading = false
    }

    private func load<Value>(
        id: String,
        title: String,
        operation: () async throws -> Value
    ) async -> (value: Value?, failure: QwishGameLoadFailure?) {
        do {
            return (try await operation(), nil)
        } catch {
            return (nil, QwishGameLoadFailure(
                id: id,
                title: title,
                message: error.localizedDescription
            ))
        }
    }

    public func startNextPathChallenge() async {
        guard let node = learningPath?.nextNode ?? learningPath?.nodes.first(where: { $0.status == "available" }) else {
            pathActionMessage = "暂无可挑战节点"
            return
        }
        await startPathChallenge(node)
    }

    public func startPathChallenge(_ node: QwishLearningPathNode) async {
        guard node.status != "locked" else {
            pathActionMessage = "该节点尚未解锁"
            return
        }
        guard let activePet = dashboard?.activePet else {
            pathActionMessage = "请先获得或选择一只训练精灵"
            return
        }
        isStartingPathChallenge = true
        pathActionMessage = nil
        lastPathAnswer = nil
        do {
            let response = try await gameService.startPathChallenge(
                nodeId: node.id,
                instanceId: activePet.instanceId
            )
            currentPathChallenge = response
            pathActionMessage = "开始挑战：\(response.node.title ?? response.node.id)"
        } catch {
            pathActionMessage = error.localizedDescription
        }
        isStartingPathChallenge = false
    }

    public func answerCurrentPathChallenge(_ answer: String) async {
        guard let challenge = currentPathChallenge else {
            pathActionMessage = "请先开始节点挑战"
            return
        }
        let trimmed = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            pathActionMessage = "请选择或输入答案"
            return
        }
        isAnsweringPathChallenge = true
        pathActionMessage = nil
        do {
            let response = try await gameService.answerPathChallenge(
                nodeId: challenge.node.id,
                answer: trimmed
            )
            lastPathAnswer = response
            dashboard = QwishGameDashboard(user: response.user)
            if let updatedPath = response.path {
                learningPath = updatedPath
            }
            if response.done {
                currentPathChallenge = nil
                pathActionMessage = response.challenge?.passed == true
                    ? "挑战通过：\(response.challenge?.score ?? response.progress.correct)/\(response.progress.total)"
                    : "挑战结束：\(response.progress.correct)/\(response.progress.total)"
            } else if let nextQuestion = response.nextQuestion {
                currentPathChallenge = QwishPathChallengeStartResponse(
                    sessionId: challenge.sessionId,
                    attemptId: challenge.attemptId,
                    mode: challenge.mode,
                    node: challenge.node,
                    passCorrect: challenge.passCorrect,
                    pet: response.pet ?? challenge.pet,
                    question: nextQuestion,
                    progress: response.progress,
                    answerUrl: challenge.answerUrl
                )
                pathActionMessage = response.correct ? "答对了，继续下一题" : "本题未答对，继续下一题"
            }
        } catch {
            pathActionMessage = error.localizedDescription
        }
        isAnsweringPathChallenge = false
    }

    public func refreshKnowledgeLadder() async {
        isLoadingKnowledgeLadder = true
        knowledgeLadderActionMessage = nil
        do {
            knowledgeLadderStatus = try await gameService.knowledgeLadderStatus()
        } catch {
            knowledgeLadderActionMessage = error.localizedDescription
        }
        isLoadingKnowledgeLadder = false
    }

    public func startKnowledgeLadderQuestion(subject: String? = nil) async {
        let resolvedSubject = subject
            ?? selectedKnowledgeLadderSubject
            ?? knowledgeLadderStatus?.coasts.first?.key
        guard let resolvedSubject, !resolvedSubject.isEmpty else {
            knowledgeLadderActionMessage = "请先选择一座海岸"
            return
        }
        guard knowledgeLadderStatus?.isOpen == true else {
            knowledgeLadderActionMessage = "知识天梯暂未开放"
            return
        }
        isStartingKnowledgeLadderQuestion = true
        knowledgeLadderActionMessage = nil
        selectedKnowledgeLadderSubject = resolvedSubject
        lastKnowledgeLadderAnswer = nil
        do {
            currentKnowledgeLadderQuestion = try await gameService.nextKnowledgeLadderQuestion(subject: resolvedSubject)
            knowledgeLadderActionMessage = "已启航：\(knowledgeLadderSubjectLabel(resolvedSubject))海岸"
        } catch {
            knowledgeLadderActionMessage = error.localizedDescription
        }
        isStartingKnowledgeLadderQuestion = false
    }

    public func answerCurrentKnowledgeLadderQuestion(choice: String) async {
        guard let question = currentKnowledgeLadderQuestion else {
            knowledgeLadderActionMessage = "请先获取一道天梯题"
            return
        }
        let trimmed = choice.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard ["A", "B", "C", "D"].contains(trimmed) else {
            knowledgeLadderActionMessage = "请选择 A-D 选项"
            return
        }
        isAnsweringKnowledgeLadder = true
        knowledgeLadderActionMessage = nil
        do {
            let response = try await gameService.answerKnowledgeLadderQuestion(
                questionId: question.id,
                choice: trimmed,
                fingerprint: question.fingerprint,
                answerToken: question.answerToken
            )
            lastKnowledgeLadderAnswer = response
            currentKnowledgeLadderQuestion = nil
            if let refreshed = try? await gameService.knowledgeLadderStatus() {
                knowledgeLadderStatus = refreshed
            }
            if let refreshedDashboard = try? await gameService.dashboard() {
                dashboard = refreshedDashboard
            }
            let exp = response.expGained ?? response.rewards?.exp ?? 0
            let equipment = response.equipmentReward?.name ?? response.rewards?.equipment?.name
            let rewardText = equipment.map { "，掉落 \($0)" } ?? ""
            knowledgeLadderActionMessage = response.correct
                ? "答对了：+\(exp) EXP\(rewardText)"
                : "本题未答对，继续挑战"
        } catch {
            knowledgeLadderActionMessage = error.localizedDescription
        }
        isAnsweringKnowledgeLadder = false
    }

    private func knowledgeLadderSubjectLabel(_ subject: String) -> String {
        knowledgeLadderStatus?.coasts.first(where: { $0.key == subject })?.label ?? subject
    }

    public func startWrongBookRetry(_ item: QwishWrongBookItem? = nil) async {
        guard let activePet = dashboard?.activePet else {
            wrongBookActionMessage = "请先获得或选择一只训练精灵"
            return
        }
        let target = item ?? wrongBook.first
        guard let target else {
            wrongBookActionMessage = "暂无错题可重练"
            return
        }
        isStartingWrongBookRetry = true
        wrongBookActionMessage = nil
        lastLessonAnswer = nil
        currentDailyLesson = nil
        currentDungeonLesson = nil
        do {
            let index = wrongBook.firstIndex(where: { $0.id == target.id })
            let response = try await gameService.retryWrongBookItem(
                id: target.itemId,
                index: index,
                instanceId: activePet.instanceId
            )
            currentWrongBookRetry = response
            wrongBookActionMessage = "开始重练：\(response.reviewOf.knowledgePoint ?? response.reviewOf.subject ?? "错题")"
        } catch {
            wrongBookActionMessage = error.localizedDescription
        }
        isStartingWrongBookRetry = false
    }

    public func answerCurrentWrongBookReview(_ answer: String) async {
        guard let retry = currentWrongBookRetry else {
            wrongBookActionMessage = "请先开始错题重练"
            return
        }
        let trimmed = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            wrongBookActionMessage = "请选择或输入答案"
            return
        }
        isAnsweringLesson = true
        wrongBookActionMessage = nil
        do {
            let response = try await gameService.answerLesson(answer: trimmed)
            lastLessonAnswer = response
            dashboard = QwishGameDashboard(user: response.user)
            if response.done {
                currentWrongBookRetry = nil
                wrongBookActionMessage = "错题重练完成：答对 \(response.progress.correct)/\(response.progress.total)"
                if let refreshed = try? await gameService.wrongBook() {
                    wrongBook = refreshed.wrongBook
                }
            } else if let nextQuestion = response.nextQuestion {
                currentWrongBookRetry = QwishWrongBookRetryResponse(
                    sessionId: retry.sessionId,
                    mode: retry.mode,
                    pet: response.pet ?? retry.pet,
                    question: nextQuestion,
                    progress: response.progress,
                    reviewOf: retry.reviewOf
                )
                wrongBookActionMessage = response.correct ? "答对了，继续下一题" : "本题未答对，继续下一题"
            }
        } catch {
            wrongBookActionMessage = error.localizedDescription
        }
        isAnsweringLesson = false
    }

    public func startDailyLesson(subject: String = "math", difficulty: Int = 2, count: Int = 5) async {
        guard let activePet = dashboard?.activePet else {
            dailyActionMessage = "请先获得或选择一只训练精灵"
            return
        }
        isStartingDailyLesson = true
        dailyActionMessage = nil
        lastLessonAnswer = nil
        currentWrongBookRetry = nil
        currentDungeonLesson = nil
        do {
            let response = try await gameService.startLesson(
                subject: subject,
                difficulty: difficulty,
                count: count,
                instanceId: activePet.instanceId
            )
            currentDailyLesson = response
            dailyActionMessage = "开始今日训练：\(response.progress.count) 题"
        } catch {
            dailyActionMessage = error.localizedDescription
        }
        isStartingDailyLesson = false
    }

    public func startDungeon(_ dungeon: QwishDungeon) async {
        guard let activePet = dashboard?.activePet else {
            dungeonActionMessage = "请先获得或选择一只训练精灵"
            return
        }
        isStartingDungeon = true
        dungeonActionMessage = nil
        lastLessonAnswer = nil
        currentDailyLesson = nil
        currentWrongBookRetry = nil
        do {
            let response = try await gameService.startDungeon(
                dungeonId: dungeon.id,
                instanceId: activePet.instanceId
            )
            currentDungeonLesson = response
            dungeonActionMessage = "进入副本：\(response.dungeon.name ?? response.dungeon.id)"
        } catch {
            dungeonActionMessage = error.localizedDescription
        }
        isStartingDungeon = false
    }

    public func refreshCoopSessions() async {
        isLoadingCoopSessions = true
        coopActionMessage = nil
        do {
            let response = try await gameService.coopDungeonSessions()
            coopSessions = response.sessions
            coopActionMessage = "共同副本已刷新：\(response.sessions.count) 个"
        } catch {
            coopActionMessage = error.localizedDescription
        }
        isLoadingCoopSessions = false
    }

    public func inviteCoopDungeon(friend: QwishFriendship, dungeon: QwishDungeon) async {
        guard dashboard?.activePet != nil else {
            coopActionMessage = "请先获得或选择一只训练精灵"
            return
        }
        isCreatingCoopSession = true
        coopActionMessage = nil
        do {
            let response = try await gameService.inviteCoopDungeon(
                friendUserId: friend.user.id,
                dungeonId: dungeon.id,
                expiresInMinutes: nil
            )
            coopSessions = mergeCoopSession(response.session, into: coopSessions)
            coopActionMessage = "已邀请 \(friend.user.username ?? "好友") 共同挑战"
        } catch {
            coopActionMessage = error.localizedDescription
        }
        isCreatingCoopSession = false
    }

    public func joinCoopDungeonSession(_ session: QwishCoopDungeonSession) async {
        await updateCoopSession(message: "已加入共同副本") {
            try await gameService.joinCoopDungeonSession(id: session.id).session
        }
    }

    public func startCoopDungeonSession(_ session: QwishCoopDungeonSession) async {
        await updateCoopSession(message: "共同副本已开始") {
            try await gameService.startCoopDungeonSession(id: session.id).session
        }
    }

    public func cancelCoopDungeonSession(_ session: QwishCoopDungeonSession) async {
        await updateCoopSession(message: "共同副本已取消") {
            try await gameService.cancelCoopDungeonSession(id: session.id).session
        }
    }

    public func submitCoopDungeonResult(_ session: QwishCoopDungeonSession, correctText: String, totalText: String) async {
        guard let activePet = dashboard?.activePet else {
            coopActionMessage = "请先获得或选择一只训练精灵"
            return
        }
        guard let total = Int(totalText.trimmingCharacters(in: .whitespacesAndNewlines)),
              let correct = Int(correctText.trimmingCharacters(in: .whitespacesAndNewlines)),
              total > 0,
              correct >= 0,
              correct <= total else {
            coopActionMessage = "请输入合法的正确数和总题数"
            return
        }
        isSubmittingCoopResult = true
        coopActionMessage = nil
        do {
            let response = try await gameService.submitCoopDungeonResult(
                sessionId: session.id,
                correct: correct,
                total: total,
                petInstanceId: activePet.instanceId
            )
            coopSessions = mergeCoopSession(response.session, into: coopSessions)
            lastCoopReward = response.reward
            if let refreshedDashboard = try? await gameService.dashboard() {
                dashboard = refreshedDashboard
            }
            let exp = response.reward?.exp ?? 0
            coopActionMessage = "共同副本完成：+\(exp) EXP"
        } catch {
            coopActionMessage = error.localizedDescription
        }
        isSubmittingCoopResult = false
    }

    private func updateCoopSession(message: String, operation: () async throws -> QwishCoopDungeonSession) async {
        isUpdatingCoopSession = true
        coopActionMessage = nil
        do {
            let session = try await operation()
            coopSessions = mergeCoopSession(session, into: coopSessions)
            coopActionMessage = message
        } catch {
            coopActionMessage = error.localizedDescription
        }
        isUpdatingCoopSession = false
    }

    private func mergeCoopSession(_ session: QwishCoopDungeonSession, into list: [QwishCoopDungeonSession]) -> [QwishCoopDungeonSession] {
        var updated = list.filter { $0.id != session.id }
        updated.insert(session, at: 0)
        return updated
    }

    public func answerCurrentDungeonLesson(_ answer: String) async {
        guard let lesson = currentDungeonLesson else {
            dungeonActionMessage = "请先进入学习副本"
            return
        }
        let trimmed = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            dungeonActionMessage = "请选择或输入答案"
            return
        }
        isAnsweringLesson = true
        dungeonActionMessage = nil
        do {
            let response = try await gameService.answerLesson(answer: trimmed)
            lastLessonAnswer = response
            dashboard = QwishGameDashboard(user: response.user)
            if let refreshed = try? await gameService.dailyStatus() {
                dailyStatus = refreshed.daily
            }
            if response.done {
                currentDungeonLesson = nil
                let reward = response.completionReward?.item ?? lesson.dungeon.rewardItem
                let suffix = reward.map { "，奖励 \($0)" } ?? ""
                dungeonActionMessage = "副本完成：答对 \(response.progress.correct)/\(response.progress.total)\(suffix)"
            } else if let nextQuestion = response.nextQuestion {
                currentDungeonLesson = QwishDungeonStartResponse(
                    sessionId: lesson.sessionId,
                    mode: lesson.mode,
                    dungeon: lesson.dungeon,
                    pet: response.pet ?? lesson.pet,
                    question: nextQuestion,
                    progress: response.progress
                )
                dungeonActionMessage = response.correct ? "答对了，继续下一题" : "本题未答对，继续下一题"
            }
        } catch {
            dungeonActionMessage = error.localizedDescription
        }
        isAnsweringLesson = false
    }

    public func answerCurrentDailyLesson(_ answer: String) async {
        guard let lesson = currentDailyLesson else {
            dailyActionMessage = "请先开始今日训练"
            return
        }
        let trimmed = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            dailyActionMessage = "请选择或输入答案"
            return
        }
        isAnsweringLesson = true
        dailyActionMessage = nil
        do {
            let response = try await gameService.answerLesson(answer: trimmed)
            lastLessonAnswer = response
            dashboard = QwishGameDashboard(user: response.user)
            if let refreshed = try? await gameService.dailyStatus() {
                dailyStatus = refreshed.daily
            }
            if response.done {
                currentDailyLesson = nil
                dailyActionMessage = "今日训练完成：答对 \(response.progress.correct)/\(response.progress.total)"
            } else if let nextQuestion = response.nextQuestion {
                currentDailyLesson = QwishLessonStartResponse(
                    sessionId: lesson.sessionId,
                    pet: response.pet ?? lesson.pet,
                    question: nextQuestion,
                    progress: response.progress
                )
                dailyActionMessage = response.correct ? "答对了，继续下一题" : "本题未答对，继续下一题"
            }
        } catch {
            dailyActionMessage = error.localizedDescription
        }
        isAnsweringLesson = false
    }

    public func claimDailyReward() async {
        isClaimingDailyReward = true
        dailyActionMessage = nil
        do {
            let response = try await gameService.claimDailyReward()
            dashboard = QwishGameDashboard(user: response.user)
            if let refreshed = try? await gameService.dailyStatus() {
                dailyStatus = refreshed.daily
            }
            let rewards = response.claim.rewards.items
                .map { "\($0.name) x\($0.qty)" }
                .joined(separator: "、")
            dailyActionMessage = rewards.isEmpty ? "每日奖励已领取" : "每日奖励已领取：\(rewards)"
        } catch {
            dailyActionMessage = error.localizedDescription
        }
        isClaimingDailyReward = false
    }

    public func pullGacha(count: Int) async {
        let normalizedCount = count == 10 ? 10 : 1
        isGachaPulling = true
        gachaActionMessage = nil
        do {
            let response = try await gameService.pullGacha(count: normalizedCount)
            lastGachaResults = response.results
            dashboard = QwishGameDashboard(user: response.user)
            if let current = gachaInfo {
                gachaInfo = QwishGachaInfoResponse(
                    coins: response.coins,
                    singleCost: current.singleCost,
                    tenCost: current.tenCost,
                    pool: current.pool,
                    rarityWeight: current.rarityWeight
                )
            }
            gachaActionMessage = "召唤完成：获得 \(response.results.count) 只精灵"
        } catch {
            gachaActionMessage = error.localizedDescription
        }
        isGachaPulling = false
    }

    public func refreshFriends() async {
        isLoadingFriends = true
        socialActionMessage = nil
        do {
            let response = try await gameService.friends()
            friends = response.friends
            pendingFriends = response.pending ?? []
            socialActionMessage = "好友已刷新：\(response.friends.count) 位"
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isLoadingFriends = false
    }

    public func searchUsers(_ query: String) async {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            friendSearchResults = []
            socialActionMessage = "请输入用户名或手机号"
            return
        }
        isSearchingUsers = true
        socialActionMessage = nil
        do {
            let response = try await gameService.searchUsers(query: trimmed)
            friendSearchResults = response.users
            socialActionMessage = response.users.isEmpty ? "没有找到用户" : "找到 \(response.users.count) 位用户"
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isSearchingUsers = false
    }

    public func requestFriend(_ user: QwishPublicUserLite) async {
        isSendingFriendRequest = true
        socialActionMessage = nil
        do {
            let response = try await gameService.requestFriend(targetUserId: user.id)
            pendingFriends = mergeFriendship(response.request, into: pendingFriends)
            socialActionMessage = "已发送好友申请：\(user.username ?? "用户 \(user.id)")"
            await refreshFriends()
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isSendingFriendRequest = false
    }

    public func acceptFriendRequest(_ friendship: QwishFriendship) async {
        isSendingFriendRequest = true
        socialActionMessage = nil
        do {
            let response = try await gameService.acceptFriendRequest(id: friendship.id)
            if let friend = response.friend {
                friends = mergeFriendship(friend, into: friends)
            }
            pendingFriends.removeAll { $0.id == friendship.id }
            socialActionMessage = "已通过好友申请"
            await refreshFriends()
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isSendingFriendRequest = false
    }

    public func rejectFriendRequest(_ friendship: QwishFriendship) async {
        isSendingFriendRequest = true
        socialActionMessage = nil
        do {
            _ = try await gameService.rejectFriendRequest(id: friendship.id)
            pendingFriends.removeAll { $0.id == friendship.id }
            socialActionMessage = "已拒绝好友申请"
            await refreshFriends()
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isSendingFriendRequest = false
    }

    public func deleteFriend(_ friendship: QwishFriendship) async {
        isSendingFriendRequest = true
        socialActionMessage = nil
        do {
            _ = try await gameService.deleteFriend(userId: friendship.user.id)
            friends.removeAll { $0.id == friendship.id }
            if selectedFriend?.id == friendship.id {
                selectedFriend = nil
                selectedFriendPokemon = []
                privateMessages = []
            }
            socialActionMessage = "已移除好友"
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isSendingFriendRequest = false
    }

    public func loadFriendPokemon(_ friendship: QwishFriendship) async {
        isLoadingFriendPokemon = true
        selectedFriend = friendship
        selectedFriendPokemon = []
        socialActionMessage = nil
        do {
            let response = try await gameService.friendPokemon(userId: friendship.user.id)
            selectedFriendPokemon = response.pokemon
            socialActionMessage = "已加载好友精灵：\(response.pokemon.count) 只"
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isLoadingFriendPokemon = false
    }

    public func loadPrivateMessages(_ friendship: QwishFriendship) async {
        isLoadingPrivateMessages = true
        selectedFriend = friendship
        privateMessages = []
        socialActionMessage = nil
        do {
            let response = try await gameService.privateMessages(friendUserId: friendship.user.id)
            privateMessages = response.messages
            socialActionMessage = "已加载私信：\(response.messages.count) 条"
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isLoadingPrivateMessages = false
    }

    public func sendPrivateMessage(to friendship: QwishFriendship, content: String) async {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            socialActionMessage = "请输入私信内容"
            return
        }
        isSendingPrivateMessage = true
        selectedFriend = friendship
        socialActionMessage = nil
        do {
            let response = try await gameService.sendPrivateMessage(toUserId: friendship.user.id, content: trimmed)
            privateMessages.append(response.message)
            socialActionMessage = "私信已发送"
        } catch {
            socialActionMessage = error.localizedDescription
        }
        isSendingPrivateMessage = false
    }

    private func mergeFriendship(_ friendship: QwishFriendship, into list: [QwishFriendship]) -> [QwishFriendship] {
        var updated = list.filter { $0.id != friendship.id }
        updated.append(friendship)
        return updated.sorted { $0.id < $1.id }
    }

    public func findWildEncounter(regionId: String? = nil) async {
        isFindingWildEncounter = true
        wildActionMessage = nil
        do {
            let resolvedRegionId = regionId ?? wildState?.progress?.currentRegionId ?? wildState?.defaultRegionId
            let response = try await gameService.wildEncounter(regionId: resolvedRegionId)
            currentWildEncounter = response
            currentWildBattle = nil
            if let progress = response.progress, let current = wildState {
                wildState = QwishWildStateResponse(
                    progress: progress,
                    regions: current.regions,
                    defaultRegionId: current.defaultRegionId
                )
            }
            let name = response.creature?.displayName ?? response.pokemon?.displayName ?? "野生精灵"
            wildActionMessage = "发现 \(name) Lv.\(response.level)"
        } catch {
            wildActionMessage = error.localizedDescription
        }
        isFindingWildEncounter = false
    }

    public func challengeCurrentWildEncounter() async {
        guard let encounter = currentWildEncounter else {
            wildActionMessage = "请先寻找野生精灵"
            return
        }
        guard let activePet = dashboard?.activePet, let instanceId = activePet.instanceId, !instanceId.isEmpty else {
            wildActionMessage = "请先选择出战精灵"
            return
        }
        await challengeWildEncounter(encounterId: encounter.encounterId, petInstanceId: instanceId)
    }

    public func retryCurrentWildBattle() async {
        guard let encounter = currentWildEncounter else {
            wildActionMessage = "请先寻找野生精灵"
            return
        }
        guard let activePet = dashboard?.activePet, let instanceId = activePet.instanceId, !instanceId.isEmpty else {
            wildActionMessage = "请先选择出战精灵"
            return
        }
        isRetryingWildBattle = true
        wildActionMessage = nil
        do {
            let response = try await gameService.retryWildBattle()
            dashboard = QwishGameDashboard(user: response.user)
            wildActionMessage = "已消耗再战次数，正在重新挑战"
            await challengeWildEncounter(encounterId: encounter.encounterId, petInstanceId: instanceId)
        } catch {
            wildActionMessage = error.localizedDescription
        }
        isRetryingWildBattle = false
    }

    private func challengeWildEncounter(encounterId: String, petInstanceId: String) async {
        isChallengingWildEncounter = true
        wildActionMessage = nil
        do {
            let response = try await gameService.challengeWildEncounter(
                encounterId: encounterId,
                petInstanceId: petInstanceId
            )
            dashboard = QwishGameDashboard(user: response.user)
            currentWildBattle = response
            if response.fled == true {
                currentWildEncounter = nil
                wildActionMessage = response.message ?? "目标已经逃走"
            } else if response.canCatch == true {
                let name = response.creature?.displayName ?? response.pokemon?.displayName ?? "野生精灵"
                wildActionMessage = "挑战胜利：\(name) 已可捕捉"
            } else if response.battle?.won == false {
                wildActionMessage = "挑战失败，可使用再战次数重试"
            } else {
                wildActionMessage = response.message ?? "挑战已结算"
            }
        } catch {
            wildActionMessage = error.localizedDescription
        }
        isChallengingWildEncounter = false
    }

    public func catchCurrentWildEncounter(ball: String) async {
        guard let encounter = currentWildEncounter else {
            wildActionMessage = "请先寻找野生精灵"
            return
        }
        isCatchingWildEncounter = true
        wildActionMessage = nil
        do {
            let response = try await gameService.catchWildEncounter(encounterId: encounter.encounterId, ball: ball)
            dashboard = QwishGameDashboard(user: response.user)
            if let progress = response.progress, let current = wildState {
                wildState = QwishWildStateResponse(
                    progress: progress,
                    regions: current.regions,
                    defaultRegionId: current.defaultRegionId
                )
            }
            currentWildEncounter = nil
            currentWildBattle = nil
            let name = response.pet?.nickname
                ?? response.pet?.displayName
                ?? response.creature?.displayName
                ?? response.pokemon?.displayName
                ?? "野生精灵"
            wildActionMessage = response.success ? "捕捉成功：\(name)" : "捕捉失败，已消耗 \(response.ball ?? ball)"
        } catch {
            wildActionMessage = error.localizedDescription
        }
        isCatchingWildEncounter = false
    }

    public func setActivePet(_ pet: QwishOwnedPet) async {
        guard let instanceId = pet.instanceId, !instanceId.isEmpty else {
            activePetActionMessage = "缺少精灵实例 ID"
            return
        }
        guard pet.active != true else {
            activePetActionMessage = "已是当前出战精灵"
            return
        }
        isSettingActivePet = true
        activePetActionMessage = nil
        do {
            let response = try await gameService.setActivePet(instanceId: instanceId)
            dashboard = QwishGameDashboard(user: response.user)
            activePetActionMessage = "已切换出战：\(response.pet.nickname ?? response.pet.displayName ?? "精灵 \(response.pet.pokemonId)")"
        } catch {
            activePetActionMessage = error.localizedDescription
        }
        isSettingActivePet = false
    }
}
