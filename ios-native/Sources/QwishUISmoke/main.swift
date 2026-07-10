import Foundation
import QwishCore
import QwishUI

enum QwishUISmokeError: Error, CustomStringConvertible {
    case failed(String)

    var description: String {
        switch self {
        case .failed(let message): return message
        }
    }
}

@main
struct QwishUISmoke {
    static func main() async throws {
        try expect(QwishNativeScreenRegistry.hasRequiredScreens(), "required native screen registry")
        try expect(QwishNativeScreen.allCases.count == 7, "native screen count")
        try expect(QwishNativeScreen.shop.title == "商城", "localized shop title")
        try expect(QwishNativeCaptureTargetRegistry.hasRequiredTargets(), "required native capture target registry")
        try expect(QwishNativeCaptureTarget.allCases.count == 12, "native capture target count")
        try expect(QwishNativeCaptureTarget.gachaSingle.sourceScreen == .gacha, "gacha single maps to gacha screen")
        try expect(QwishNativeCaptureTarget.gachaTen.screenshotFilename == "ios-native-ui-gacha-ten.png", "gacha ten screenshot filename")
        try expect(QwishNativeCaptureTarget.shopMembership.sourceScreen == .shop, "shop membership maps to shop screen")
        try expect(QwishNativeCaptureTarget.shopStarshop.reviewFocus.contains("套装"), "shop starshop review focus")
        try expect(QwishNativeCaptureTargetRegistry.requiredScreenshotFilenames.contains("ios-native-ui-shop-coins.png"), "shop coins screenshot filename registry")
        try expect(QwishNativeNavigationLayout.allCases == [.compactTabs, .regularSidebar], "native navigation layouts")
        try expect(QwishNativeNavigationLayout.authenticatedScreens == [.home, .warehouse, .wild, .gacha, .shop, .profile], "authenticated navigation screen order")
        try expect(QwishNativeNavigationLayout.universalDeviceFamilies == ["iPhone", "iPad"], "universal device family contract")
        try expect(QwishNativeNavigationLayout.preferred(horizontalSizeClassDescription: "regular") == .regularSidebar, "regular size class uses sidebar")
        try expect(QwishNativeNavigationLayout.preferred(horizontalSizeClassDescription: "compact") == .compactTabs, "compact size class uses tabs")
        try expect(QwishNativeLaunchReviewCopy.zodiacWildCaptureRule.contains("12 生肖不进入野外捕捉池"), "native zodiac rule copy")
        try expect(QwishNativeLaunchReviewCopy.gachaProbabilityDisclosure.contains("rarityWeight"), "native gacha probability copy")
        try expect(QwishNativeLaunchReviewCopy.appleIapOnly == "iOS 数字商品仅通过 Apple In-App Purchase 购买。", "native Apple IAP only copy")
        try expect(QwishNativeLaunchReviewCopy.minorPaymentLimits.contains("8-16 周岁：单次≤50 元 / 每月≤200 元"), "native minor payment copy")
        try expect(QwishNativeLaunchReviewCopy.requiredNativeUiReadinessCopy.count >= 10, "native review copy registry")

        if #available(iOS 16.0, macOS 13.0, *) {
            let config = QwishAPIConfiguration(baseURL: URL(string: "https://qwish.test")!)
            let client = QwishAPIClient(configuration: config)
            let tokenStore = QwishInMemoryTokenStore()
            let auth = QwishAuthService(apiClient: client, tokenStore: tokenStore)
            let game = QwishGameService(apiClient: client, tokenStore: tokenStore)
            let storeKit = QwishStoreKitService(apiClient: client, tokenStore: tokenStore)
            let session = QwishSessionViewModel(authService: auth)
            let gameData = QwishGameDashboardViewModel(gameService: game)
            let storeKitViewModel = QwishStoreKitViewModel(storeKitService: storeKit)
            _ = QwishRootView(apiConfiguration: config)
            _ = QwishRootView(apiConfiguration: config, captureTargetID: "shop-coins")
            _ = QwishLoginView(session: session)
            _ = QwishHomeView(gameData: gameData, remoteAssetBaseURL: config.baseURL)
            _ = QwishHomeView(gameData: gameData, remoteAssetBaseURL: config.baseURL, captureTarget: .home)
            _ = QwishWarehouseView(gameData: gameData, remoteAssetBaseURL: config.baseURL)
            _ = QwishWarehouseView(gameData: gameData, remoteAssetBaseURL: config.baseURL, captureTarget: .warehouse)
            _ = QwishWildView(gameData: gameData, remoteAssetBaseURL: config.baseURL)
            _ = QwishWildView(gameData: gameData, remoteAssetBaseURL: config.baseURL, captureTarget: .wild)
            _ = QwishGachaView(gameData: gameData, remoteAssetBaseURL: config.baseURL)
            _ = QwishGachaView(gameData: gameData, remoteAssetBaseURL: config.baseURL, initialCaptureTarget: .gachaTen)
            _ = QwishShopView(gameData: gameData, storeKit: storeKitViewModel)
            _ = QwishShopView(gameData: gameData, storeKit: storeKitViewModel, initialCaptureTarget: .shopCoins)
            _ = QwishProfileView(apiConfiguration: config, session: session)
            _ = QwishProfileView(apiConfiguration: config, session: session, captureTarget: .profile)
            try expect(QwishAppleIAPOrderKind.starShopSet(setId: "star-shop-common").productID == "com.qwish.starshop.set.common", "star shop set product id mapping")
            try await testGameDataPartialFailure()
            try await testPokedexViewModel()
            try await testWrongBookReviewViewModel()
            try await testDailyLessonClaimViewModel()
            try await testDungeonLessonViewModel()
            try await testActivePetSwitchViewModel()
            try await testWildEncounterCatchViewModel()
            try await testWildChallengeRetryViewModel()
            try await testLearningPathChallengeViewModel()
            try await testKnowledgeLadderViewModel()
            try await testSocialFriendsMessagingViewModel()
            try await testCoopDungeonSessionViewModel()
            try await testSessionFeedbackViewModel()
            try await testSessionDiagnosticsViewModel()
        }

        print("QwishUISmoke passed")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testGameDataPartialFailure() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: PartialFailureGameData())
        await viewModel.refreshAll()

        try expect(viewModel.isLoading == false, "partial refresh clears loading")
        try expect(viewModel.pokedex.count == 1, "partial refresh keeps successful pokedex data")
        try expect(viewModel.pokedex.first?.displayName == "星火狐", "partial refresh decodes successful pokedex item")
        try expect(viewModel.loadFailures.map(\.id).sorted() == ["daily", "dungeons", "gacha", "learningPath", "pokedexView", "starShop", "wild", "wrongBook"], "partial refresh records failed sections")
        try expect(viewModel.errorMessage?.contains("抽卡") == true, "partial refresh surfaces localized failure summary")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testPokedexViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: PokedexDetailGameData())
        await viewModel.refreshAll()

        try expect(viewModel.pokedexView?.summary.seenCount == 2, "pokedex view seen count")
        try expect(viewModel.pokedexView?.summary.caughtCount == 1, "pokedex view caught count")
        try expect(viewModel.pokedexView?.entries.first?.pokemon.displayName == "星火狐", "pokedex view entry name")
        try expect(viewModel.pokedexView?.entries.first?.pokemon.totalStats == 318, "pokedex view entry total stats")
        try expect(viewModel.dashboard?.activePet?.pokemonId == 1, "pokedex detail active pet")
        try expect(viewModel.loadFailures.isEmpty, "pokedex detail refresh succeeds")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testWrongBookReviewViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: WrongBookReviewGameData())
        await viewModel.refreshAll()

        try expect(viewModel.wrongBook.count == 1, "wrongbook refresh loads item")
        try expect(viewModel.wrongBook.first?.question.contains("1 + 1") == true, "wrongbook item question")

        await viewModel.startWrongBookRetry()

        try expect(viewModel.isStartingWrongBookRetry == false, "wrongbook retry clears start loading")
        try expect(viewModel.currentWrongBookRetry?.sessionId == "review-1", "wrongbook retry stored")
        try expect(viewModel.currentWrongBookRetry?.question.prompt.contains("1 + 2") == true, "wrongbook retry question")
        try expect(viewModel.wrongBookActionMessage?.contains("开始重练") == true, "wrongbook retry message")

        await viewModel.answerCurrentWrongBookReview("3")

        try expect(viewModel.isAnsweringLesson == false, "wrongbook answer clears loading")
        try expect(viewModel.currentWrongBookRetry?.question.prompt.contains("2 + 2") == true, "wrongbook answer stores next question")
        try expect(viewModel.lastLessonAnswer?.correct == true, "wrongbook answer stores result")
        try expect(viewModel.dashboard?.user.coins == 92, "wrongbook answer refreshes dashboard")

        await viewModel.answerCurrentWrongBookReview("4")

        try expect(viewModel.currentWrongBookRetry == nil, "wrongbook completion clears retry")
        try expect(viewModel.wrongBook.isEmpty, "wrongbook completion refreshes wrongbook")
        try expect(viewModel.wrongBookActionMessage?.contains("错题重练完成") == true, "wrongbook completion message")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testDailyLessonClaimViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: DailyLessonClaimGameData())
        await viewModel.refreshAll()

        try expect(viewModel.dailyStatus?.answered == 9, "daily refresh loads answered")
        try expect(viewModel.dailyStatus?.goals.correct == 8, "daily refresh loads goals")

        await viewModel.startDailyLesson()

        try expect(viewModel.isStartingDailyLesson == false, "daily lesson clears start loading")
        try expect(viewModel.currentDailyLesson?.sessionId == "lesson-1", "daily lesson stored")
        try expect(viewModel.currentDailyLesson?.question.prompt.contains("4 + 4") == true, "daily lesson prompt")

        await viewModel.answerCurrentDailyLesson("8")

        try expect(viewModel.isAnsweringLesson == false, "daily lesson answer clears loading")
        try expect(viewModel.currentDailyLesson == nil, "daily lesson completion clears lesson")
        try expect(viewModel.dailyStatus?.complete == true, "daily lesson answer refreshes status")
        try expect(viewModel.dailyActionMessage?.contains("今日训练完成") == true, "daily lesson completion message")

        await viewModel.claimDailyReward()

        try expect(viewModel.isClaimingDailyReward == false, "daily claim clears loading")
        try expect(viewModel.dailyStatus?.claimed == true, "daily claim refreshes status")
        try expect(viewModel.dashboard?.user.bag?.contains(where: { $0.name == "great-ball" }) == true, "daily claim refreshes bag")
        try expect(viewModel.dailyActionMessage?.contains("每日奖励已领取") == true, "daily claim message")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testDungeonLessonViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: DungeonLessonGameData())
        await viewModel.refreshAll()

        try expect(viewModel.dungeons.count == 1, "dungeon refresh loads one dungeon")
        try expect(viewModel.dungeons.first?.id == "math-forest", "dungeon refresh id")

        let dungeon = try expectNonNil(viewModel.dungeons.first, "dungeon exists")
        await viewModel.startDungeon(dungeon)

        try expect(viewModel.isStartingDungeon == false, "dungeon start clears loading")
        try expect(viewModel.currentDungeonLesson?.sessionId == "dungeon-1", "dungeon lesson stored")
        try expect(viewModel.currentDungeonLesson?.question.prompt.contains("4 + 4") == true, "dungeon question prompt")
        try expect(viewModel.currentDailyLesson == nil, "dungeon start clears daily lesson")
        try expect(viewModel.currentWrongBookRetry == nil, "dungeon start clears wrongbook retry")

        await viewModel.answerCurrentDungeonLesson("8")

        try expect(viewModel.isAnsweringLesson == false, "dungeon answer clears loading")
        try expect(viewModel.currentDungeonLesson == nil, "dungeon completion clears lesson")
        try expect(viewModel.dailyStatus?.answered == 10, "dungeon answer refreshes daily status")
        try expect(viewModel.dashboard?.user.bag?.contains(where: { $0.name == "exp-candy-s" }) == true, "dungeon answer refreshes reward bag")
        try expect(viewModel.dungeonActionMessage?.contains("副本完成") == true, "dungeon lesson completion message")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testActivePetSwitchViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: ActivePetSwitchGameData())
        await viewModel.refreshAll()
        let target = try expectNonNil(
            viewModel.dashboard?.user.pokemon?.first(where: { $0.instanceId == "pet-b" }),
            "target pet exists before switch"
        )
        try expect(viewModel.dashboard?.activePet?.instanceId == "pet-a", "initial active pet")

        await viewModel.setActivePet(target)

        try expect(viewModel.isSettingActivePet == false, "active switch clears loading")
        try expect(viewModel.dashboard?.activePet?.instanceId == "pet-b", "active switch updates dashboard")
        try expect(viewModel.activePetActionMessage?.contains("月泉鹿") == true, "active switch message names pet")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testWildEncounterCatchViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: WildEncounterCatchGameData())
        await viewModel.refreshAll()
        try expect(viewModel.dashboard?.user.bag?.first?.name == "poke-ball", "wild smoke has catch ball")

        await viewModel.findWildEncounter(regionId: "grassland")

        try expect(viewModel.isFindingWildEncounter == false, "wild encounter clears loading")
        try expect(viewModel.currentWildEncounter?.encounterId == "enc-1", "wild encounter stored")
        try expect(viewModel.wildActionMessage?.contains("发现") == true, "wild encounter message")

        await viewModel.catchCurrentWildEncounter(ball: "poke-ball")

        try expect(viewModel.isCatchingWildEncounter == false, "wild catch clears loading")
        try expect(viewModel.currentWildEncounter == nil, "wild catch clears encounter")
        try expect(viewModel.dashboard?.user.pokemon?.contains(where: { $0.instanceId == "wild-1" }) == true, "wild catch refreshes user pokemon")
        try expect(viewModel.wildActionMessage?.contains("捕捉成功") == true, "wild catch success message")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testWildChallengeRetryViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: WildChallengeRetryGameData())
        await viewModel.refreshAll()
        await viewModel.findWildEncounter(regionId: "ancient-ruins")

        try expect(viewModel.currentWildEncounter?.requiresBattle == true, "wild challenge encounter requires battle")
        await viewModel.challengeCurrentWildEncounter()

        try expect(viewModel.isChallengingWildEncounter == false, "wild challenge clears loading")
        try expect(viewModel.currentWildBattle?.battle?.won == false, "wild challenge stores loss")
        try expect(viewModel.wildActionMessage?.contains("挑战失败") == true, "wild challenge loss message")

        await viewModel.retryCurrentWildBattle()

        try expect(viewModel.isRetryingWildBattle == false, "wild retry clears loading")
        try expect(viewModel.currentWildBattle?.canCatch == true, "wild retry challenge earns catch")
        try expect(viewModel.wildActionMessage?.contains("挑战胜利") == true, "wild retry success message")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testLearningPathChallengeViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: LearningPathChallengeGameData())
        await viewModel.refreshAll()

        try expect(viewModel.learningPath?.nextNode?.id == "math-add", "learning path next node")
        await viewModel.startNextPathChallenge()

        try expect(viewModel.isStartingPathChallenge == false, "path challenge clears start loading")
        try expect(viewModel.currentPathChallenge?.node.id == "math-add", "path challenge stored")
        try expect(viewModel.currentPathChallenge?.question.prompt.contains("1 + 1") == true, "path challenge question prompt")

        await viewModel.answerCurrentPathChallenge("2")

        try expect(viewModel.isAnsweringPathChallenge == false, "path answer clears loading")
        try expect(viewModel.currentPathChallenge == nil, "path answer clears done challenge")
        try expect(viewModel.learningPath?.nodes.first?.status == "completed", "path answer updates path")
        try expect(viewModel.pathActionMessage?.contains("挑战通过") == true, "path answer pass message")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testKnowledgeLadderViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: KnowledgeLadderGameData())

        await viewModel.refreshKnowledgeLadder()

        try expect(viewModel.knowledgeLadderStatus?.isOpen == true, "ladder status open")
        try expect(viewModel.knowledgeLadderStatus?.coasts.first?.key == "math", "ladder status coast")
        try expect(viewModel.knowledgeLadderStatus?.bySubject?["math"]?.progress == 7, "ladder status progress")

        await viewModel.startKnowledgeLadderQuestion(subject: "math")

        try expect(viewModel.isStartingKnowledgeLadderQuestion == false, "ladder next clears loading")
        try expect(viewModel.currentKnowledgeLadderQuestion?.id == "kl-1", "ladder question stored")
        try expect(viewModel.currentKnowledgeLadderQuestion?.fingerprint == "fp-1", "ladder question fingerprint")
        try expect(viewModel.selectedKnowledgeLadderSubject == "math", "ladder selected subject")

        await viewModel.answerCurrentKnowledgeLadderQuestion(choice: "B")

        try expect(viewModel.isAnsweringKnowledgeLadder == false, "ladder answer clears loading")
        try expect(viewModel.currentKnowledgeLadderQuestion == nil, "ladder answer clears question")
        try expect(viewModel.lastKnowledgeLadderAnswer?.correct == true, "ladder answer stored")
        try expect(viewModel.knowledgeLadderStatus?.dailyUsed == 3, "ladder answer refreshes status")
        try expect(viewModel.dashboard?.activePet?.level == 7, "ladder answer refreshes dashboard")
        try expect(viewModel.knowledgeLadderActionMessage?.contains("答对了") == true, "ladder answer message")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testSocialFriendsMessagingViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: SocialFriendsMessagingGameData())

        await viewModel.refreshFriends()

        try expect(viewModel.isLoadingFriends == false, "social friends clears loading")
        try expect(viewModel.friends.first?.user.username == "ios_friend", "social loads friends")
        try expect(viewModel.pendingFriends.first?.direction == "incoming", "social loads pending")

        await viewModel.searchUsers("ios")

        try expect(viewModel.isSearchingUsers == false, "social search clears loading")
        try expect(viewModel.friendSearchResults.first?.username == "ios_new_friend", "social search result")

        let searchUser = try expectNonNil(viewModel.friendSearchResults.first, "social search user exists")
        await viewModel.requestFriend(searchUser)

        try expect(viewModel.isSendingFriendRequest == false, "social request clears loading")
        try expect(viewModel.pendingFriends.contains(where: { $0.user.id == 24 }), "social request adds pending")

        let incoming = try expectNonNil(viewModel.pendingFriends.first(where: { $0.direction == "incoming" }), "social incoming request exists")
        await viewModel.acceptFriendRequest(incoming)

        try expect(viewModel.friends.contains(where: { $0.user.id == 23 }), "social accept adds friend")

        let friend = try expectNonNil(viewModel.friends.first(where: { $0.user.id == 22 }), "social accepted friend exists")
        await viewModel.loadFriendPokemon(friend)

        try expect(viewModel.isLoadingFriendPokemon == false, "social pokemon clears loading")
        try expect(viewModel.selectedFriendPokemon.first?.displayName == "星火狐", "social loads friend pokemon")
        try expect(viewModel.selectedFriendPokemon.first?.canInteract == false, "social friend pokemon readonly")

        await viewModel.loadPrivateMessages(friend)

        try expect(viewModel.isLoadingPrivateMessages == false, "social messages clears loading")
        try expect(viewModel.privateMessages.first?.content == "一起训练吗？", "social loads messages")

        await viewModel.sendPrivateMessage(to: friend, content: "好，一起刷副本")

        try expect(viewModel.isSendingPrivateMessage == false, "social send clears loading")
        try expect(viewModel.privateMessages.last?.content == "好，一起刷副本", "social appends sent message")
        try expect(viewModel.socialActionMessage?.contains("私信已发送") == true, "social send message")

        await viewModel.deleteFriend(friend)

        try expect(viewModel.friends.contains(where: { $0.user.id == 22 }) == false, "social delete removes friend")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testCoopDungeonSessionViewModel() async throws {
        let viewModel = QwishGameDashboardViewModel(gameService: CoopDungeonSessionGameData())
        await viewModel.refreshAll()
        await viewModel.refreshFriends()

        try expect(viewModel.dungeons.first?.id == "math-forest", "coop loads dungeon choices")
        try expect(viewModel.coopSessions.first?.permissions?.canStart == true, "coop loads ready session")

        let friend = try expectNonNil(viewModel.friends.first, "coop friend exists")
        let dungeon = try expectNonNil(viewModel.dungeons.first, "coop dungeon exists")
        await viewModel.inviteCoopDungeon(friend: friend, dungeon: dungeon)

        try expect(viewModel.isCreatingCoopSession == false, "coop invite clears loading")
        try expect(viewModel.coopSessions.contains(where: { $0.id == "coop-created" }), "coop invite stores session")

        let invited = try expectNonNil(viewModel.coopSessions.first(where: { $0.id == "coop-invited" }), "coop incoming invite exists")
        await viewModel.joinCoopDungeonSession(invited)

        try expect(viewModel.coopSessions.first(where: { $0.id == "coop-invited" })?.status == "ready", "coop join updates session")

        let ready = try expectNonNil(viewModel.coopSessions.first(where: { $0.id == "coop-ready" }), "coop ready exists")
        await viewModel.startCoopDungeonSession(ready)

        let active = try expectNonNil(viewModel.coopSessions.first(where: { $0.id == "coop-ready" }), "coop active exists")
        try expect(active.status == "in-progress", "coop start updates status")
        try expect(active.permissions?.canSubmitResult == true, "coop start allows result")

        await viewModel.submitCoopDungeonResult(active, correctText: "5", totalText: "6")

        try expect(viewModel.isSubmittingCoopResult == false, "coop submit clears loading")
        try expect(viewModel.coopSessions.first(where: { $0.id == "coop-ready" })?.status == "completed", "coop submit completes")
        try expect(viewModel.lastCoopReward?.exp == 28, "coop stores reward")
        try expect(viewModel.dashboard?.activePet?.level == 7, "coop submit refreshes dashboard")

        let created = try expectNonNil(viewModel.coopSessions.first(where: { $0.id == "coop-created" }), "coop created exists")
        await viewModel.cancelCoopDungeonSession(created)

        try expect(viewModel.coopSessions.first(where: { $0.id == "coop-created" })?.status == "cancelled", "coop cancel updates session")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testSessionFeedbackViewModel() async throws {
        var seenPaths: [String] = []
        let auth = makeAuthService(token: "qwish_token_feedback_ui") { request in
            let path = request.url?.path ?? ""
            seenPaths.append(path)
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_feedback_ui", "ui feedback bearer")

            switch path {
            case "/api/user/feedback/me":
                try expect(request.httpMethod == "GET", "ui feedback list method")
                return jsonResponse("""
                {
                  "feedbacks": [
                    {
                      "id": 7,
                      "content": "抽卡页按钮点不动",
                      "status": "replied",
                      "adminReply": "已收到，正在修复",
                      "createdAt": "2026-06-05T08:00:00.000Z",
                      "repliedAt": "2026-06-05T08:30:00.000Z"
                    }
                  ],
                  "todayRemaining": 1,
                  "dailyLimit": 2
                }
                """)
            case "/api/user/feedback":
                try expect(request.httpMethod == "POST", "ui feedback submit method")
                let body = try jsonBody(request)
                try expect(body["content"] as? String == "商城按钮点不动 & 裂图", "ui feedback submit content")
                return jsonResponse("""
                {
                  "ok": true,
                  "feedback": {
                    "id": 8,
                    "content": "商城按钮点不动 &amp; 裂图",
                    "status": "unread",
                    "adminReply": null,
                    "createdAt": "2026-06-05T09:00:00.000Z",
                    "repliedAt": null
                  },
                  "todayRemaining": 0
                }
                """)
            default:
                throw QwishUISmokeError.failed("unexpected feedback path \(path)")
            }
        }

        let session = QwishSessionViewModel(authService: auth)
        await session.refreshFeedbacks()

        try expect(session.isLoadingFeedback == false, "ui feedback list clears loading")
        try expect(session.feedbacks.first?.id == 7, "ui feedback list stores item")
        try expect(session.feedbacks.first?.adminReply?.contains("正在修复") == true, "ui feedback list stores admin reply")
        try expect(session.feedbackTodayRemaining == 1, "ui feedback list stores remaining")
        try expect(session.feedbackDailyLimit == 2, "ui feedback list stores daily limit")

        await session.submitFeedback("商城按钮点不动 & 裂图")

        try expect(session.isSubmittingFeedback == false, "ui feedback submit clears loading")
        try expect(session.feedbacks.first?.id == 8, "ui feedback submit prepends feedback")
        try expect(session.feedbacks.first?.content.contains("&amp;") == true, "ui feedback submit stores sanitized content")
        try expect(session.feedbackTodayRemaining == 0, "ui feedback submit stores remaining")
        try expect(session.feedbackMessage?.contains("反馈已提交") == true, "ui feedback submit message")
        try expect(seenPaths == ["/api/user/feedback/me", "/api/user/feedback"], "ui feedback request order")
    }

    @available(iOS 16.0, macOS 13.0, *)
    @MainActor
    private static func testSessionDiagnosticsViewModel() async throws {
        let tokenStore = QwishInMemoryTokenStore(token: "qwish_token_diagnostics_ui")
        let client = makeClient { request in
            try expect(request.url?.path == "/api/client-errors", "ui diagnostics path")
            try expect(request.httpMethod == "POST", "ui diagnostics method")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_diagnostics_ui", "ui diagnostics bearer")
            let body = try jsonBody(request)
            try expect(body["message"] as? String == "iOS native manual diagnostic report", "ui diagnostics message")
            try expect(body["source"] as? String == "ios-native-profile", "ui diagnostics source")
            try expect(body["url"] as? String == "qwish://native/profile", "ui diagnostics url")
            return jsonResponse("{ \"ok\": true }")
        }
        let auth = QwishAuthService(apiClient: client, tokenStore: tokenStore)
        let diagnostics = QwishDiagnosticsService(apiClient: client, tokenStore: tokenStore)
        let session = QwishSessionViewModel(authService: auth, diagnosticsService: diagnostics)

        await session.reportNativeDiagnostics()

        try expect(session.isReportingDiagnostics == false, "ui diagnostics clears loading")
        try expect(session.diagnosticsMessage?.contains("诊断已上报") == true, "ui diagnostics success message")
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        if !condition() { throw QwishUISmokeError.failed(message) }
    }

    private static func expectNonNil<Value>(_ value: Value?, _ message: String) throws -> Value {
        guard let value else { throw QwishUISmokeError.failed(message) }
        return value
    }

    private static func makeAuthService(
        token: String,
        handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data)
    ) -> QwishAuthService {
        let client = makeClient(handler: handler)
        return QwishAuthService(apiClient: client, tokenStore: QwishInMemoryTokenStore(token: token))
    }

    private static func makeClient(
        handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data)
    ) -> QwishAPIClient {
        QwishUISmokeMockURLProtocol.handler = handler
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [QwishUISmokeMockURLProtocol.self]
        let session = URLSession(configuration: config)
        return QwishAPIClient(
            configuration: QwishAPIConfiguration(baseURL: URL(string: "https://qwish.test")!),
            session: session
        )
    }

    private static func jsonBody(_ request: URLRequest) throws -> [String: Any] {
        guard let data = request.httpBody ?? readBodyStream(request.httpBodyStream),
              let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw QwishUISmokeError.failed("missing JSON request body")
        }
        return json
    }

    private static func readBodyStream(_ stream: InputStream?) -> Data? {
        guard let stream else { return nil }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 1024)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            if count < 0 { return nil }
            if count == 0 { break }
            data.append(buffer, count: count)
        }
        return data
    }
}

private final class QwishUISmokeMockURLProtocol: URLProtocol {
    static var handler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool {
        true
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    override func startLoading() {
        guard let handler = Self.handler else {
            client?.urlProtocol(self, didFailWithError: QwishUISmokeError.failed("missing handler"))
            return
        }
        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

private func jsonResponse(_ string: String, status: Int = 200) -> (HTTPURLResponse, Data) {
    let url = URL(string: "https://qwish.test")!
    let response = HTTPURLResponse(
        url: url,
        statusCode: status,
        httpVersion: "HTTP/1.1",
        headerFields: ["Content-Type": "application/json"]
    )!
    return (response, Data(string.utf8))
}

private extension QwishGameDataProviding {
    func learningPath() async throws -> QwishLearningPathResponse {
        throw NSError(domain: "QwishUISmoke", code: 20, userInfo: [NSLocalizedDescriptionKey: "learning path unavailable"])
    }

    func startPathChallenge(nodeId: String, instanceId: String?) async throws -> QwishPathChallengeStartResponse {
        throw NSError(domain: "QwishUISmoke", code: 21, userInfo: [NSLocalizedDescriptionKey: "path challenge unavailable"])
    }

    func answerPathChallenge(nodeId: String, answer: String) async throws -> QwishPathChallengeAnswerResponse {
        throw NSError(domain: "QwishUISmoke", code: 22, userInfo: [NSLocalizedDescriptionKey: "path answer unavailable"])
    }
}

private final class SocialFriendsMessagingGameData: QwishGameDataProviding {
    private var friendIds: Set<Int> = [22]
    private var pendingIds: Set<Int> = [23]
    private var sentMessages: [QwishPrivateMessage] = []

    func dashboard() async throws -> QwishGameDashboard? {
        nil
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": null, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 91, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 92, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 93, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 94, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func friends() async throws -> QwishFriendsResponse {
        let friends = try friendIds.sorted().map { try Self.friendship(userId: $0, status: "accepted", direction: "outgoing") }
        let pending = try pendingIds.sorted().map { try Self.friendship(userId: $0, status: "pending", direction: $0 == 23 ? "incoming" : "outgoing") }
        return try Self.decode("""
        {
          "friends": \(Self.jsonString(friends)),
          "pending": \(Self.jsonString(pending))
        }
        """)
    }

    func searchUsers(query: String) async throws -> QwishUserSearchResponse {
        if query != "ios" {
            throw QwishUISmokeError.failed("social search query")
        }
        return try Self.decode("""
        {
          "users": [
            { "id": 24, "username": "ios_new_friend", "schoolId": null, "disabled": false, "pokemonCount": 0 }
          ],
          "cooldownMs": 30000
        }
        """)
    }

    func requestFriend(targetUserId: Int) async throws -> QwishFriendRequestResponse {
        if targetUserId != 24 {
            throw QwishUISmokeError.failed("social request target")
        }
        pendingIds.insert(targetUserId)
        return try Self.decode("""
        { "request": \(Self.jsonString(try Self.friendship(userId: targetUserId, status: "pending", direction: "outgoing"))) }
        """)
    }

    func acceptFriendRequest(id: Int) async throws -> QwishFriendActionResponse {
        if id != 23 {
            throw QwishUISmokeError.failed("social accept id")
        }
        pendingIds.remove(23)
        friendIds.insert(23)
        return try Self.decode("""
        { "friend": \(Self.jsonString(try Self.friendship(userId: 23, status: "accepted", direction: "incoming"))) }
        """)
    }

    func rejectFriendRequest(id: Int) async throws -> QwishFriendActionResponse {
        pendingIds.remove(id)
        return try Self.decode("""
        { "request": \(Self.jsonString(try Self.friendship(userId: id, status: "rejected", direction: "outgoing"))) }
        """)
    }

    func deleteFriend(userId: Int) async throws -> QwishFriendActionResponse {
        friendIds.remove(userId)
        return try Self.decode("{ \"ok\": true }")
    }

    func friendPokemon(userId: Int) async throws -> QwishFriendPokemonResponse {
        if userId != 22 || !friendIds.contains(userId) {
            throw QwishUISmokeError.failed("social pokemon friend")
        }
        return try Self.decode("""
        {
          "user": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
          "pokemon": [
            {
              "instanceId": "friend-pet-1",
              "pokemonId": 1,
              "nickname": "星火狐",
              "displayName": "星火狐",
              "level": 8,
              "friendship": 30,
              "active": true,
              "source": "gacha",
              "types": ["fire"],
              "sprites": {},
              "canInteract": false,
              "canPlayCry": false,
              "cry": null
            }
          ],
          "readonly": true
        }
        """)
    }

    func privateMessages(friendUserId: Int) async throws -> QwishPrivateMessagesResponse {
        if friendUserId != 22 {
            throw QwishUISmokeError.failed("social messages friend")
        }
        let base: QwishPrivateMessagesResponse = try Self.decode("""
        {
          "messages": [
            {
              "id": 40,
              "fromUserId": 22,
              "toUserId": 7,
              "fromUsername": "ios_friend",
              "toUsername": "native_ios_user",
              "content": "一起训练吗？",
              "createdAt": "2026-06-05T01:00:00.000Z"
            }
          ]
        }
        """)
        let messages = base.messages + sentMessages
        return try Self.decode("""
        { "messages": \(Self.jsonString(messages)) }
        """)
    }

    func sendPrivateMessage(toUserId: Int, content: String) async throws -> QwishPrivateMessageSendResponse {
        if toUserId != 22 || content != "好，一起刷副本" {
            throw QwishUISmokeError.failed("social send body")
        }
        let response: QwishPrivateMessageSendResponse = try Self.decode("""
        {
          "message": {
            "id": 41,
            "fromUserId": 7,
            "toUserId": 22,
            "fromUsername": "native_ios_user",
            "toUsername": "ios_friend",
            "content": "好，一起刷副本",
            "createdAt": "2026-06-05T01:01:00.000Z"
          }
        }
        """)
        sentMessages.append(response.message)
        return response
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 100, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 95, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 96, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("{ \"version\": \"smoke\", \"sets\": [] }")
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func friendship(userId: Int, status: String, direction: String) throws -> QwishFriendship {
        try decode("""
        {
          "id": \(userId),
          "status": "\(status)",
          "direction": "\(direction)",
          "user": { "id": \(userId), "username": "\(username(userId))", "schoolId": null, "disabled": false, "pokemonCount": \(userId == 24 ? 0 : 1) },
          "createdAt": "2026-06-05T00:00:00.000Z",
          "updatedAt": "2026-06-05T00:10:00.000Z"
        }
        """)
    }

    private static func username(_ userId: Int) -> String {
        switch userId {
        case 22: return "ios_friend"
        case 23: return "ios_pending"
        case 24: return "ios_new_friend"
        default: return "ios_user_\(userId)"
        }
    }

    private static func jsonString<Value: Encodable>(_ value: Value) throws -> String {
        let data = try JSONEncoder().encode(value)
        return String(decoding: data, as: UTF8.self)
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private final class CoopDungeonSessionGameData: QwishGameDataProviding {
    private var sessions: [QwishCoopDungeonSession] = []
    private var completed = false

    init() {
        sessions = [
            try! Self.session(id: "coop-ready", status: "ready", hostId: 7, partnerId: 22, canStart: true),
            try! Self.session(id: "coop-invited", status: "invited", hostId: 22, partnerId: 7, canJoin: true),
        ]
    }

    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decode("""
        {
          "id": 7,
          "username": "native_ios_user",
          "phone": "13960000007",
          "role": "student",
          "mode": "casual",
          "coins": 100,
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": \(completed ? 7 : 6), "active": true }
          ],
          "bag": []
        }
        """))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("{ \"progress\": null, \"regions\": [], \"defaultRegionId\": \"grassland\" }")
    }

    func dungeons() async throws -> QwishDungeonsResponse {
        try Self.decode("""
        {
          "grade": 3,
          "dungeons": [
            {
              "id": "math-forest",
              "name": "数学森林",
              "subject": "math",
              "displaySubject": "math",
              "subjectLabel": "数学",
              "difficulty": 3,
              "count": 6,
              "rewardItem": "exp-candy-s",
              "description": "练习计算、应用题和面积。"
            }
          ]
        }
        """)
    }

    func friends() async throws -> QwishFriendsResponse {
        try Self.decode("""
        {
          "friends": [
            {
              "id": 10,
              "status": "accepted",
              "direction": "outgoing",
              "user": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
              "createdAt": "2026-06-05T00:00:00.000Z",
              "updatedAt": "2026-06-05T00:10:00.000Z"
            }
          ],
          "pending": []
        }
        """)
    }

    func coopDungeonSessions() async throws -> QwishCoopDungeonSessionsResponse {
        QwishCoopDungeonSessionsResponse(sessions: sessions)
    }

    func inviteCoopDungeon(friendUserId: Int, dungeonId: String, expiresInMinutes: Int?) async throws -> QwishCoopDungeonSessionResponse {
        if friendUserId != 22 || dungeonId != "math-forest" {
            throw QwishUISmokeError.failed("coop invite request")
        }
        let created = try Self.session(id: "coop-created", status: "invited", hostId: 7, partnerId: 22, canCancel: true)
        sessions.insert(created, at: 0)
        return QwishCoopDungeonSessionResponse(session: created)
    }

    func joinCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        if id != "coop-invited" {
            throw QwishUISmokeError.failed("coop join id")
        }
        let joined = try Self.session(id: id, status: "ready", hostId: 22, partnerId: 7, canCancel: true)
        replace(joined)
        return QwishCoopDungeonSessionResponse(session: joined)
    }

    func startCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        if id != "coop-ready" {
            throw QwishUISmokeError.failed("coop start id")
        }
        let started = try Self.session(id: id, status: "in-progress", hostId: 7, partnerId: 22, canCancel: true, canSubmitResult: true)
        replace(started)
        return QwishCoopDungeonSessionResponse(session: started)
    }

    func cancelCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        let cancelled = try Self.session(id: id, status: "cancelled", hostId: 7, partnerId: 22)
        replace(cancelled)
        return QwishCoopDungeonSessionResponse(session: cancelled)
    }

    func submitCoopDungeonResult(sessionId: String, correct: Int, total: Int, petInstanceId: String?) async throws -> QwishCoopDungeonResultResponse {
        if sessionId != "coop-ready" || correct != 5 || total != 6 || petInstanceId != "pet-a" {
            throw QwishUISmokeError.failed("coop result request")
        }
        completed = true
        let completedSession: QwishCoopDungeonSession = try Self.decode("""
        {
          "id": "coop-ready",
          "status": "completed",
          "dungeon": \(Self.dungeonJson),
          "host": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 },
          "partner": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
          "createdAt": "2026-06-05T00:00:00.000Z",
          "updatedAt": "2026-06-05T00:20:00.000Z",
          "expiresAt": "2026-06-05T01:00:00.000Z",
          "completedAt": "2026-06-05T00:20:00.000Z",
          "result": {
            "completedByUserId": 7,
            "submissions": [
              { "user": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 }, "correct": 5, "total": 6, "accuracy": 0.8333, "petInstanceId": "pet-a", "submittedAt": "2026-06-05T00:20:00.000Z" }
            ],
            "rewards": [{ "userId": 7, "petInstanceId": "pet-a", "exp": 28, "friendship": 2, "awardedAt": "2026-06-05T00:20:00.000Z" }],
            "summary": { "totalCorrect": 5, "totalQuestions": 6, "accuracy": 0.8333 }
          },
          "permissions": { "canJoin": false, "canStart": false, "canCancel": false, "canSubmitResult": false }
        }
        """)
        replace(completedSession)
        return try Self.decode("""
        {
          "session": \(Self.jsonString(completedSession)),
          "reward": { "userId": 7, "petInstanceId": "pet-a", "exp": 28, "friendship": 2, "awardedAt": "2026-06-05T00:20:00.000Z" }
        }
        """)
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 100, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 101, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 102, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("{ \"version\": \"smoke\", \"sets\": [] }")
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 103, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 104, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 105, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 106, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    private func replace(_ session: QwishCoopDungeonSession) {
        sessions.removeAll { $0.id == session.id }
        sessions.insert(session, at: 0)
    }

    private static func session(
        id: String,
        status: String,
        hostId: Int,
        partnerId: Int,
        canJoin: Bool = false,
        canStart: Bool = false,
        canCancel: Bool = false,
        canSubmitResult: Bool = false
    ) throws -> QwishCoopDungeonSession {
        try decode("""
        {
          "id": "\(id)",
          "status": "\(status)",
          "dungeon": \(dungeonJson),
          "host": { "id": \(hostId), "username": "\(username(hostId))", "schoolId": null, "disabled": false, "pokemonCount": 1 },
          "partner": { "id": \(partnerId), "username": "\(username(partnerId))", "schoolId": null, "disabled": false, "pokemonCount": 1 },
          "createdAt": "2026-06-05T00:00:00.000Z",
          "updatedAt": "2026-06-05T00:05:00.000Z",
          "expiresAt": "2026-06-05T01:00:00.000Z",
          "permissions": { "canJoin": \(canJoin), "canStart": \(canStart), "canCancel": \(canCancel), "canSubmitResult": \(canSubmitResult) }
        }
        """)
    }

    private static var dungeonJson: String {
        """
        { "id": "math-forest", "name": "数学森林", "subject": "math", "displaySubject": "math", "subjectLabel": "数学", "difficulty": 3, "count": 6, "rewardItem": "exp-candy-s", "description": "练习计算、应用题和面积。" }
        """
    }

    private static func username(_ userId: Int) -> String {
        userId == 22 ? "ios_friend" : "native_ios_user"
    }

    private static func jsonString<Value: Encodable>(_ value: Value) throws -> String {
        let data = try JSONEncoder().encode(value)
        return String(decoding: data, as: UTF8.self)
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private struct PartialFailureGameData: QwishGameDataProviding {
    func dashboard() async throws -> QwishGameDashboard? {
        nil
    }

    func wildState() async throws -> QwishWildStateResponse {
        throw NSError(domain: "QwishUISmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "wild unavailable"])
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 6, userInfo: [NSLocalizedDescriptionKey: "wild encounter unavailable"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 7, userInfo: [NSLocalizedDescriptionKey: "wild catch unavailable"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 8, userInfo: [NSLocalizedDescriptionKey: "wild challenge unavailable"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 9, userInfo: [NSLocalizedDescriptionKey: "wild retry unavailable"])
    }

    func dungeons() async throws -> QwishDungeonsResponse {
        throw NSError(domain: "QwishUISmoke", code: 10, userInfo: [NSLocalizedDescriptionKey: "dungeons unavailable"])
    }

    func startDungeon(dungeonId: String, instanceId: String?) async throws -> QwishDungeonStartResponse {
        throw NSError(domain: "QwishUISmoke", code: 11, userInfo: [NSLocalizedDescriptionKey: "dungeon start unavailable"])
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        throw NSError(domain: "QwishUISmoke", code: 2, userInfo: [NSLocalizedDescriptionKey: "gacha unavailable"])
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 4, userInfo: [NSLocalizedDescriptionKey: "gacha pull unavailable"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 5, userInfo: [NSLocalizedDescriptionKey: "active pet unavailable"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        throw NSError(domain: "QwishUISmoke", code: 3, userInfo: [NSLocalizedDescriptionKey: "shop unavailable"])
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        [
            QwishPokemonSummary(
                id: 1,
                name: "spark-fox",
                displayName: "星火狐",
                types: ["fire"],
                rarity: "common"
            )
        ]
    }
}

private struct PokedexDetailGameData: QwishGameDataProviding {
    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decode("""
        {
          "id": 14,
          "username": "ios_pokedex",
          "phone": "13960000014",
          "role": "student",
          "mode": "casual",
          "coins": 100,
          "pokedexSummary": { "owned": 1, "total": 438, "completionRate": 0.0023 },
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 9, "active": true, "stars": 2, "source": "gacha" },
            { "instanceId": "pet-b", "pokemonId": 2, "displayName": "月泉鹿", "level": 6, "active": false, "stars": 1, "source": "wild-catch" }
          ],
          "bag": []
        }
        """))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 41, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 42, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 43, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 44, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func learningPath() async throws -> QwishLearningPathResponse {
        try Self.decode("""
        { "path": { "grade": 3, "nodes": [] } }
        """)
    }

    func startPathChallenge(nodeId: String, instanceId: String?) async throws -> QwishPathChallengeStartResponse {
        throw NSError(domain: "QwishUISmoke", code: 45, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func answerPathChallenge(nodeId: String, answer: String) async throws -> QwishPathChallengeAnswerResponse {
        throw NSError(domain: "QwishUISmoke", code: 46, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 100, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 47, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 48, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        [
            QwishPokemonSummary(id: 1, name: "spark-fox", displayName: "星火狐", types: ["fire"], rarity: "common", totalStats: 318),
            QwishPokemonSummary(id: 2, name: "moon-deer", displayName: "月泉鹿", types: ["water"], rarity: "common", totalStats: 304),
        ]
    }

    func pokedexView() async throws -> QwishPokedexResponse {
        try Self.decode("""
        {
          "summary": { "seenCount": 2, "caughtCount": 1, "total": 438 },
          "entries": [
            {
              "pokemon": { "id": 1, "name": "spark-fox", "displayName": "星火狐", "types": ["fire"], "rarity": "common", "totalStats": 318 },
              "tier": "common",
              "tierLabel": "常见",
              "seen": true,
              "caught": true,
              "seenCount": 3,
              "caughtCount": 1,
              "regions": ["grassland"]
            },
            {
              "pokemon": { "id": 2, "name": "moon-deer", "displayName": "月泉鹿", "types": ["water"], "rarity": "common", "totalStats": 304 },
              "tier": "common",
              "tierLabel": "常见",
              "seen": true,
              "caught": false,
              "seenCount": 1,
              "caughtCount": 0,
              "regions": ["grassland"]
            }
          ]
        }
        """)
    }

    func wrongBook() async throws -> QwishWrongBookResponse {
        try Self.decode("""
        { "wrongBook": [] }
        """)
    }

    func dailyStatus() async throws -> QwishDailyStatusResponse {
        try Self.decode("""
        {
          "daily": {
            "date": "2026-06-05",
            "answered": 0,
            "correct": 0,
            "claimed": false,
            "goals": { "answered": 10, "correct": 8 },
            "complete": false
          }
        }
        """)
    }

    func dungeons() async throws -> QwishDungeonsResponse {
        try Self.decode("""
        { "grade": 3, "dungeons": [] }
        """)
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private final class DailyLessonClaimGameData: QwishGameDataProviding {
    private var lessonAnswered = false
    private var rewardClaimed = false

    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decodeUser(coins: 91, bag: "[]"))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func learningPath() async throws -> QwishLearningPathResponse {
        try Self.decode("""
        { "path": { "grade": 3, "nodes": [] } }
        """)
    }

    func wrongBook() async throws -> QwishWrongBookResponse {
        try Self.decode("""
        { "wrongBook": [] }
        """)
    }

    func dailyStatus() async throws -> QwishDailyStatusResponse {
        if rewardClaimed {
            return try Self.decode("""
            {
              "daily": {
                "date": "2026-06-05",
                "answered": 10,
                "correct": 8,
                "claimed": true,
                "goals": { "answered": 10, "correct": 8 },
                "complete": true
              }
            }
            """)
        }
        if lessonAnswered {
            return try Self.decode("""
            {
              "daily": {
                "date": "2026-06-05",
                "answered": 10,
                "correct": 8,
                "claimed": false,
                "goals": { "answered": 10, "correct": 8 },
                "complete": true
              }
            }
            """)
        }
        return try Self.decode("""
        {
          "daily": {
            "date": "2026-06-05",
            "answered": 9,
            "correct": 8,
            "claimed": false,
            "goals": { "answered": 10, "correct": 8 },
            "complete": false
          }
        }
        """)
    }

    func startLesson(subject: String, difficulty: Int, count: Int, instanceId: String?) async throws -> QwishLessonStartResponse {
        if subject != "math" || difficulty != 2 || count != 5 || instanceId != "pet-a" {
            throw QwishUISmokeError.failed("daily lesson start request")
        }
        return try Self.decode("""
        {
          "sessionId": "lesson-1",
          "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
          "question": { "questionId": "lesson-q-1", "type": "single-choice", "prompt": "计算：4 + 4 = ?", "choices": ["6", "7", "8", "9"], "subject": "math", "difficulty": 2, "knowledgePoint": "math.arithmetic.add" },
          "progress": { "index": 0, "count": 5, "correct": 0, "total": 5 }
        }
        """)
    }

    func answerLesson(answer: String) async throws -> QwishLessonAnswerResponse {
        if answer != "8" {
            throw QwishUISmokeError.failed("daily lesson answer")
        }
        lessonAnswered = true
        return try Self.decode("""
        {
          "correct": true,
          "correctAnswer": "8",
          "reward": { "exp": 3, "coins": 1 },
          "user": {
            "id": 16,
            "username": "ios_daily",
            "phone": "13960000016",
            "role": "student",
            "mode": "casual",
            "coins": 92,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
            ],
            "bag": []
          },
          "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
          "done": true,
          "nextQuestion": null,
          "progress": { "index": 5, "count": 5, "correct": 5, "total": 5 }
        }
        """)
    }

    func claimDailyReward() async throws -> QwishDailyClaimResponse {
        rewardClaimed = true
        return try Self.decode("""
        {
          "user": {
            "id": 16,
            "username": "ios_daily",
            "phone": "13960000016",
            "role": "student",
            "mode": "casual",
            "coins": 92,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
            ],
            "bag": [
              { "name": "exp-candy-m", "displayName": "经验糖果M", "qty": 1 },
              { "name": "great-ball", "displayName": "高级捕捉卡", "qty": 1 }
            ]
          },
          "claim": {
            "ok": true,
            "rewards": {
              "items": [
                { "name": "exp-candy-m", "qty": 1 },
                { "name": "great-ball", "qty": 1 }
              ]
            }
          }
        }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 61, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 62, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 63, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 64, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 91, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 65, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 66, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func decodeUser(coins: Int, bag: String) throws -> QwishUser {
        try decode("""
        {
          "id": 16,
          "username": "ios_daily",
          "phone": "13960000016",
          "role": "student",
          "mode": "casual",
          "coins": \(coins),
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
          ],
          "bag": \(bag)
        }
        """)
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private final class DungeonLessonGameData: QwishGameDataProviding {
    private var dungeonAnswered = false

    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decode("""
        {
          "id": 17,
          "username": "ios_dungeon",
          "phone": "13960000017",
          "role": "student",
          "mode": "casual",
          "coins": 91,
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
          ],
          "bag": []
        }
        """))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func dungeons() async throws -> QwishDungeonsResponse {
        try Self.decode("""
        {
          "grade": 3,
          "dungeons": [
            {
              "id": "math-forest",
              "name": "数学森林",
              "subject": "math",
              "displaySubject": "math",
              "subjectLabel": "数学",
              "difficulty": 3,
              "count": 6,
              "rewardItem": "exp-candy-s",
              "description": "练习计算、应用题和面积。"
            }
          ]
        }
        """)
    }

    func startDungeon(dungeonId: String, instanceId: String?) async throws -> QwishDungeonStartResponse {
        if dungeonId != "math-forest" || instanceId != "pet-a" {
            throw QwishUISmokeError.failed("dungeon start request")
        }
        return try Self.decode("""
        {
          "sessionId": "dungeon-1",
          "mode": "dungeon",
          "dungeon": {
            "id": "math-forest",
            "name": "数学森林",
            "subject": "math",
            "displaySubject": "math",
            "subjectLabel": "数学",
            "difficulty": 3,
            "count": 6,
            "rewardItem": "exp-candy-s",
            "description": "练习计算、应用题和面积。"
          },
          "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
          "question": { "questionId": "dungeon-q-1", "type": "single-choice", "prompt": "计算：4 + 4 = ?", "choices": ["6", "7", "8", "9"], "subject": "math", "difficulty": 3, "knowledgePoint": "math.arithmetic.add" },
          "progress": { "index": 0, "count": 6, "correct": 0, "total": 6 }
        }
        """)
    }

    func answerLesson(answer: String) async throws -> QwishLessonAnswerResponse {
        if answer != "8" {
            throw QwishUISmokeError.failed("dungeon answer request")
        }
        dungeonAnswered = true
        return try Self.decode("""
        {
          "correct": true,
          "correctAnswer": "8",
          "reward": { "exp": 3, "coins": 1 },
          "completionReward": { "item": "exp-candy-s", "reason": "副本通关奖励", "bonus": null },
          "user": {
            "id": 17,
            "username": "ios_dungeon",
            "phone": "13960000017",
            "role": "student",
            "mode": "casual",
            "coins": 92,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
            ],
            "bag": [{ "name": "exp-candy-s", "displayName": "经验糖果S", "qty": 1 }]
          },
          "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
          "done": true,
          "nextQuestion": null,
          "progress": { "index": 6, "count": 6, "correct": 6, "total": 6 }
        }
        """)
    }

    func dailyStatus() async throws -> QwishDailyStatusResponse {
        if dungeonAnswered {
            return try Self.decode("""
            {
              "daily": {
                "date": "2026-06-05",
                "answered": 10,
                "correct": 8,
                "claimed": false,
                "goals": { "answered": 10, "correct": 8 },
                "complete": true
              }
            }
            """)
        }
        return try Self.decode("""
        {
          "daily": {
            "date": "2026-06-05",
            "answered": 9,
            "correct": 7,
            "claimed": false,
            "goals": { "answered": 10, "correct": 8 },
            "complete": false
          }
        }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 71, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 72, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 73, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 74, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 91, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 75, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 76, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private final class WrongBookReviewGameData: QwishGameDataProviding {
    private var answerCount = 0
    private var completedReview = false

    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decode("""
        {
          "id": 15,
          "username": "ios_wrongbook",
          "phone": "13960000015",
          "role": "student",
          "mode": "casual",
          "coins": 91,
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
          ],
          "bag": []
        }
        """))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func learningPath() async throws -> QwishLearningPathResponse {
        try Self.decode("""
        { "path": { "grade": 3, "nodes": [] } }
        """)
    }

    func wrongBook() async throws -> QwishWrongBookResponse {
        if completedReview {
            return try Self.decode("""
            { "wrongBook": [] }
            """)
        }
        return try Self.decode("""
        {
          "wrongBook": [
            {
              "id": "wrong-1",
              "at": "2026-06-05T00:00:00.000Z",
              "question": "1 + 1 = ?",
              "answer": "2",
              "given": "3",
              "subject": "math",
              "difficulty": 1,
              "knowledgePoint": "math.arithmetic.add",
              "type": "single-choice"
            }
          ]
        }
        """)
    }

    func retryWrongBookItem(id: String?, index: Int?, instanceId: String?) async throws -> QwishWrongBookRetryResponse {
        if id != "wrong-1" || index != 0 || instanceId != "pet-a" {
            throw QwishUISmokeError.failed("wrongbook retry request")
        }
        return try Self.decode("""
        {
          "sessionId": "review-1",
          "mode": "wrongbook-review",
          "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
          "question": { "questionId": "review-q-1", "type": "single-choice", "prompt": "计算：1 + 2 = ?", "choices": ["2", "3", "4", "5"], "subject": "math", "difficulty": 1, "knowledgePoint": "math.arithmetic.add" },
          "progress": { "index": 0, "count": 2, "correct": 0, "total": 2 },
          "reviewOf": {
            "id": "wrong-1",
            "at": "2026-06-05T00:00:00.000Z",
            "question": "1 + 1 = ?",
            "answer": "2",
            "given": "3",
            "subject": "math",
            "difficulty": 1,
            "knowledgePoint": "math.arithmetic.add",
            "type": "single-choice"
          }
        }
        """)
    }

    func answerLesson(answer: String) async throws -> QwishLessonAnswerResponse {
        answerCount += 1
        if answerCount == 1 {
            if answer != "3" {
                throw QwishUISmokeError.failed("wrongbook first answer")
            }
            return try Self.decode("""
            {
              "correct": true,
              "correctAnswer": "3",
              "reward": { "exp": 3, "coins": 1 },
              "user": {
                "id": 15,
                "username": "ios_wrongbook",
                "phone": "13960000015",
                "role": "student",
                "mode": "casual",
                "coins": 92,
                "pokemon": [
                  { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
                ],
                "bag": []
              },
              "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
              "done": false,
              "nextQuestion": { "questionId": "review-q-2", "type": "single-choice", "prompt": "计算：2 + 2 = ?", "choices": ["3", "4", "5", "6"], "subject": "math", "difficulty": 1, "knowledgePoint": "math.arithmetic.add" },
              "progress": { "index": 1, "count": 2, "correct": 1, "total": 2 }
            }
            """)
        }
        if answer != "4" {
            throw QwishUISmokeError.failed("wrongbook second answer")
        }
        completedReview = true
        return try Self.decode("""
        {
          "correct": true,
          "correctAnswer": "4",
          "reward": { "exp": 3, "coins": 1 },
          "user": {
            "id": 15,
            "username": "ios_wrongbook",
            "phone": "13960000015",
            "role": "student",
            "mode": "casual",
            "coins": 93,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
            ],
            "bag": []
          },
          "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
          "done": true,
          "nextQuestion": null,
          "progress": { "index": 2, "count": 2, "correct": 2, "total": 2 }
        }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 51, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 52, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 53, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 54, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 91, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 55, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 56, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private struct ActivePetSwitchGameData: QwishGameDataProviding {
    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decodeUser(activeInstanceId: "pet-a"))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 7, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 8, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 9, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 10, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 100, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 6, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        if instanceId != "pet-b" {
            throw QwishUISmokeError.failed("active switch target id")
        }
        return try Self.decode("""
        {
          "user": {
            "id": 9,
            "username": "ios_active_switch",
            "phone": "13960000009",
            "role": "student",
            "mode": "casual",
            "coins": 100,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 5, "active": false },
              { "instanceId": "pet-b", "pokemonId": 2, "displayName": "月泉鹿", "level": 8, "active": true }
            ],
            "bag": []
          },
          "pet": { "instanceId": "pet-b", "pokemonId": 2, "displayName": "月泉鹿", "level": 8, "active": true }
        }
        """)
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func decodeUser(activeInstanceId: String) throws -> QwishUser {
        try decode("""
        {
          "id": 9,
          "username": "ios_active_switch",
          "phone": "13960000009",
          "role": "student",
          "mode": "casual",
          "coins": 100,
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 5, "active": \(activeInstanceId == "pet-a") },
            { "instanceId": "pet-b", "pokemonId": 2, "displayName": "月泉鹿", "level": 8, "active": \(activeInstanceId == "pet-b") }
          ],
          "bag": []
        }
        """)
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private struct WildEncounterCatchGameData: QwishGameDataProviding {
    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decode("""
        {
          "id": 11,
          "username": "ios_wild",
          "phone": "13960000011",
          "role": "student",
          "mode": "casual",
          "coins": 100,
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 5, "active": true }
          ],
          "bag": [{ "name": "poke-ball", "displayName": "卡牌收服", "qty": 3 }]
        }
        """))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        if regionId != "grassland" {
            throw QwishUISmokeError.failed("wild encounter region id")
        }
        return try Self.decode("""
        {
          "mode": "creature",
          "encounterId": "enc-1",
          "creature": { "id": 3, "displayName": "月泉鹿", "types": ["water"], "rarity": "common", "fusionOnly": false },
          "pokemon": { "id": 3, "displayName": "月泉鹿", "types": ["water"], "rarity": "common", "fusionOnly": false },
          "level": 4,
          "tier": "common",
          "tierLabel": "常见",
          "region": { "id": "grassland", "displayName": "初心草地" },
          "catchRates": { "poke-ball": 0.6 },
          "requiresBattle": false,
          "isBaseForm": true,
          "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }
        }
        """)
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        if encounterId != "enc-1" || ball != "poke-ball" {
            throw QwishUISmokeError.failed("wild catch request")
        }
        return try Self.decode("""
        {
          "mode": "creature",
          "success": true,
          "chance": 0.6,
          "ball": "poke-ball",
          "creatureId": 3,
          "level": 4,
          "creature": { "id": 3, "displayName": "月泉鹿", "types": ["water"], "rarity": "common", "fusionOnly": false },
          "pokemon": { "id": 3, "displayName": "月泉鹿", "types": ["water"], "rarity": "common", "fusionOnly": false },
          "pet": { "instanceId": "wild-1", "pokemonId": 3, "displayName": "月泉鹿", "level": 4, "active": false, "source": "wild-catch" },
          "user": {
            "id": 11,
            "username": "ios_wild",
            "phone": "13960000011",
            "role": "student",
            "mode": "casual",
            "coins": 100,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 5, "active": true },
              { "instanceId": "wild-1", "pokemonId": 3, "displayName": "月泉鹿", "level": 4, "active": false, "source": "wild-catch" }
            ],
            "bag": [{ "name": "poke-ball", "displayName": "卡牌收服", "qty": 2 }]
          },
          "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }
        }
        """)
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 11, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 12, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 100, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 9, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 10, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private final class WildChallengeRetryGameData: QwishGameDataProviding {
    private var challengeCount = 0

    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decode("""
        {
          "id": 12,
          "username": "ios_wild_pk",
          "phone": "13960000012",
          "role": "student",
          "mode": "casual",
          "coins": 100,
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 12, "active": true }
          ],
          "bag": [{ "name": "great-ball", "displayName": "高级捕捉卡", "qty": 2 }]
        }
        """))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "ancient-ruins", "currentNodeId": "ruins-1" }, "regions": [], "defaultRegionId": "ancient-ruins" }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        if regionId != "ancient-ruins" {
            throw QwishUISmokeError.failed("wild challenge region id")
        }
        return try Self.decode("""
        {
          "mode": "creature",
          "encounterId": "enc-battle-1",
          "creature": { "id": 33, "displayName": "岩冠兽", "types": ["rock"], "rarity": "rare", "fusionOnly": false },
          "pokemon": { "id": 33, "displayName": "岩冠兽", "types": ["rock"], "rarity": "rare", "fusionOnly": false },
          "level": 16,
          "tier": "rare",
          "tierLabel": "稀有",
          "requiresBattle": true,
          "isBaseForm": false,
          "progress": { "currentRegionId": "ancient-ruins", "currentNodeId": "ruins-1" }
        }
        """)
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 13, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        if encounterId != "enc-battle-1" || petInstanceId != "pet-a" {
            throw QwishUISmokeError.failed("wild challenge request")
        }
        challengeCount += 1
        if challengeCount == 1 {
            return try Self.decode("""
            {
              "mode": "creature",
              "battle": {
                "ok": true,
                "won": false,
                "canCatch": false,
                "targetFainted": false,
                "turns": [{ "turn": 1, "actor": "player", "target": "wild", "actorName": "星火狐", "damage": 8, "effectiveness": 1, "targetHp": 22, "targetMaxHp": 30, "move": { "label": "火花" } }]
              },
              "canCatch": false,
              "catchRates": { "great-ball": 0.35 },
              "retryStatus": { "date": "2026-06-05", "used": 0, "max": 3, "remaining": 3 },
              "user": {
                "id": 12,
                "username": "ios_wild_pk",
                "phone": "13960000012",
                "role": "student",
                "mode": "casual",
                "coins": 100,
                "pokemon": [
                  { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 12, "active": true }
                ],
                "bag": [{ "name": "great-ball", "displayName": "高级捕捉卡", "qty": 2 }]
              },
              "creature": { "id": 33, "displayName": "岩冠兽", "types": ["rock"], "rarity": "rare", "fusionOnly": false }
            }
            """)
        }
        return try Self.decode("""
        {
          "mode": "creature",
          "battle": {
            "ok": true,
            "won": true,
            "canCatch": true,
            "targetFainted": false,
            "expGained": 12,
            "turns": [{ "turn": 1, "actor": "player", "target": "wild", "actorName": "星火狐", "damage": 18, "effectiveness": 2, "targetHp": 6, "targetMaxHp": 30, "move": { "label": "火花" } }]
          },
          "canCatch": true,
          "catchRates": { "great-ball": 0.72 },
          "user": {
            "id": 12,
            "username": "ios_wild_pk",
            "phone": "13960000012",
            "role": "student",
            "mode": "casual",
            "coins": 100,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 12, "active": true }
            ],
            "bag": [{ "name": "great-ball", "displayName": "高级捕捉卡", "qty": 2 }]
          },
          "creature": { "id": 33, "displayName": "岩冠兽", "types": ["rock"], "rarity": "rare", "fusionOnly": false }
        }
        """)
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        try Self.decode("""
        {
          "retry": { "date": "2026-06-05", "used": 1, "max": 3, "remaining": 2 },
          "evolvedChallenge": { "date": "2026-06-05", "failCount": 1, "max": 3, "remaining": 2 },
          "user": {
            "id": 12,
            "username": "ios_wild_pk",
            "phone": "13960000012",
            "role": "student",
            "mode": "casual",
            "coins": 100,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 12, "active": true }
            ],
            "bag": [{ "name": "great-ball", "displayName": "高级捕捉卡", "qty": 2 }]
          }
        }
        """)
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 100, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 14, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 15, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private struct LearningPathChallengeGameData: QwishGameDataProviding {
    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decode("""
        {
          "id": 13,
          "username": "ios_learning",
          "phone": "13960000013",
          "role": "student",
          "mode": "casual",
          "coins": 100,
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
          ],
          "bag": []
        }
        """))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func learningPath() async throws -> QwishLearningPathResponse {
        try Self.decode("""
        {
          "path": {
            "grade": 3,
            "nextNode": { "id": "math-add", "title": "加法训练", "subject": "math", "chapter": "数学海岸", "order": 1, "status": "available", "challengeCount": 1, "passCorrect": 1 },
            "nodes": [
              { "id": "math-add", "title": "加法训练", "subject": "math", "chapter": "数学海岸", "order": 1, "status": "available", "challengeCount": 1, "passCorrect": 1 }
            ]
          }
        }
        """)
    }

    func startPathChallenge(nodeId: String, instanceId: String?) async throws -> QwishPathChallengeStartResponse {
        if nodeId != "math-add" || instanceId != "pet-a" {
            throw QwishUISmokeError.failed("path challenge start request")
        }
        return try Self.decode("""
        {
          "sessionId": "path-1",
          "attemptId": "path-1",
          "mode": "path-challenge",
          "node": { "id": "math-add", "title": "加法训练", "subject": "math", "chapter": "数学海岸", "order": 1, "status": "available", "challengeCount": 1, "passCorrect": 1 },
          "passCorrect": 1,
          "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
          "question": { "questionId": "q-1", "type": "single-choice", "prompt": "计算：1 + 1 = ?", "choices": ["1", "2", "3", "4"], "subject": "math", "difficulty": 1, "knowledgePoint": "math.arithmetic.add" },
          "progress": { "index": 0, "count": 1, "correct": 0, "total": 1 },
          "answerUrl": "/api/learning/path/math-add/challenge/answer"
        }
        """)
    }

    func answerPathChallenge(nodeId: String, answer: String) async throws -> QwishPathChallengeAnswerResponse {
        if nodeId != "math-add" || answer != "2" {
            throw QwishUISmokeError.failed("path challenge answer request")
        }
        return try Self.decode("""
        {
          "correct": true,
          "correctAnswer": "2",
          "reward": { "exp": 3, "coins": 1 },
          "user": {
            "id": 13,
            "username": "ios_learning",
            "phone": "13960000013",
            "role": "student",
            "mode": "casual",
            "coins": 101,
            "pokemon": [
              { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true }
            ],
            "bag": []
          },
          "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
          "done": true,
          "nextQuestion": null,
          "progress": { "index": 1, "count": 1, "correct": 1, "total": 1 },
          "challenge": { "attemptId": "path-1", "status": "completed", "score": 1, "total": 1, "accuracy": 1, "passCorrect": 1, "passed": true, "completion": { "ok": true, "alreadyCompleted": false, "rewards": { "exp": 12, "item": "exp-candy-s" } } },
          "path": {
            "grade": 3,
            "nextNode": { "id": "english-vocab-color", "title": "颜色词汇", "subject": "english", "chapter": "英语海岸", "order": 2, "status": "available", "challengeCount": 1, "passCorrect": 1 },
            "nodes": [
              { "id": "math-add", "title": "加法训练", "subject": "math", "chapter": "数学海岸", "order": 1, "status": "completed", "challengeCount": 1, "passCorrect": 1 },
              { "id": "english-vocab-color", "title": "颜色词汇", "subject": "english", "chapter": "英语海岸", "order": 2, "status": "available", "challengeCount": 1, "passCorrect": 1 }
            ]
          }
        }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 30, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 31, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 32, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 33, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 100, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 34, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 35, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}

private final class KnowledgeLadderGameData: QwishGameDataProviding {
    private var answered = false

    func dashboard() async throws -> QwishGameDashboard? {
        QwishGameDashboard(user: try Self.decode("""
        {
          "id": 18,
          "username": "ios_ladder",
          "phone": "13960000018",
          "role": "student",
          "mode": "casual",
          "coins": 91,
          "pokemon": [
            { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": \(answered ? 7 : 6), "active": true }
          ],
          "bag": []
        }
        """))
    }

    func wildState() async throws -> QwishWildStateResponse {
        try Self.decode("""
        { "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }, "regions": [], "defaultRegionId": "grassland" }
        """)
    }

    func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        throw NSError(domain: "QwishUISmoke", code: 81, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        throw NSError(domain: "QwishUISmoke", code: 82, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        throw NSError(domain: "QwishUISmoke", code: 83, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func retryWildBattle() async throws -> QwishWildRetryResponse {
        throw NSError(domain: "QwishUISmoke", code: 84, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func learningPath() async throws -> QwishLearningPathResponse {
        try Self.decode("""
        { "path": { "grade": 3, "nodes": [] } }
        """)
    }

    func startPathChallenge(nodeId: String, instanceId: String?) async throws -> QwishPathChallengeStartResponse {
        throw NSError(domain: "QwishUISmoke", code: 85, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func answerPathChallenge(nodeId: String, answer: String) async throws -> QwishPathChallengeAnswerResponse {
        throw NSError(domain: "QwishUISmoke", code: 86, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func knowledgeLadderStatus() async throws -> QwishKnowledgeLadderStatusResponse {
        if answered {
            return try Self.decode("""
            {
              "isOpen": true,
              "nextOpenAt": null,
              "currentSession": { "dateKey": "2026-06-06" },
              "tier": "free",
              "dailyLimit": 10,
              "dailyUsed": 3,
              "grade": 3,
              "stage": "小学",
              "coasts": [{ "key": "math", "label": "数学" }],
              "currentProgress": 8,
              "totalQuestions": 50,
              "bySubject": {
                "math": { "progress": 8, "total": 50, "todayAnswered": 3, "dropCounter": 3, "correctCount": 7 }
              },
              "history": [
                { "at": "2026-06-06T01:00:00.000Z", "date": "2026-06-06", "subject": "math", "questionId": "kl-1", "correct": true, "exp": 15, "total": 1 }
              ],
              "userProgress": {
                "totalAnswered": 8,
                "correctAnswered": 7,
                "todayAnswered": 3,
                "dailyLimit": 10,
                "tier": "free",
                "nextRewardAt": 2
              }
            }
            """)
        }
        return try Self.decode("""
        {
          "isOpen": true,
          "nextOpenAt": null,
          "currentSession": { "dateKey": "2026-06-06" },
          "tier": "free",
          "dailyLimit": 10,
          "dailyUsed": 2,
          "grade": 3,
          "stage": "小学",
          "coasts": [{ "key": "math", "label": "数学" }],
          "currentProgress": 7,
          "totalQuestions": 50,
          "bySubject": {
            "math": { "progress": 7, "total": 50, "todayAnswered": 2, "dropCounter": 2, "correctCount": 6 }
          },
          "history": [],
          "userProgress": {
            "totalAnswered": 7,
            "correctAnswered": 6,
            "todayAnswered": 2,
            "dailyLimit": 10,
            "tier": "free",
            "nextRewardAt": 3
          }
        }
        """)
    }

    func nextKnowledgeLadderQuestion(subject: String) async throws -> QwishKnowledgeLadderQuestionResponse {
        if subject != "math" {
            throw QwishUISmokeError.failed("ladder next subject")
        }
        return try Self.decode("""
        {
          "id": "kl-1",
          "fingerprint": "fp-1",
          "answerToken": "tok-1",
          "question": "计算：1 + 1 = ?",
          "prompt": "计算：1 + 1 = ?",
          "choices": ["1", "2", "3", "4"],
          "subject": "math",
          "knowledgePoint": "math.arithmetic.add",
          "difficulty": 2,
          "grade": 3,
          "source": "cache"
        }
        """)
    }

    func answerKnowledgeLadderQuestion(
        questionId: String,
        choice: String,
        fingerprint: String?,
        answerToken: String?
    ) async throws -> QwishKnowledgeLadderAnswerResponse {
        if questionId != "kl-1" || choice != "B" || fingerprint != "fp-1" || answerToken != "tok-1" {
            throw QwishUISmokeError.failed("ladder answer request")
        }
        answered = true
        return try Self.decode("""
        {
          "correct": true,
          "explanation": "1 + 1 = 2",
          "correctAnswer": "B",
          "expGained": 15,
          "expAppliedToPetId": "pet-a",
          "subject": "math",
          "totalAnswered": 8,
          "correctAnswered": 7,
          "coinReward": 0,
          "coins": 91,
          "subjectProgress": 8,
          "subjectTotal": 50,
          "subjectDropCounter": 3,
          "nextRewardAt": 7,
          "equipmentReward": null,
          "rewards": { "exp": 15, "equipment": null }
        }
        """)
    }

    func gachaInfo() async throws -> QwishGachaInfoResponse {
        QwishGachaInfoResponse(coins: 91, singleCost: 1, tenCost: 9, pool: 426)
    }

    func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        throw NSError(domain: "QwishUISmoke", code: 87, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        throw NSError(domain: "QwishUISmoke", code: 88, userInfo: [NSLocalizedDescriptionKey: "unused"])
    }

    func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try Self.decode("""
        { "version": "smoke", "sets": [] }
        """)
    }

    func pokedex() async throws -> [QwishPokemonSummary] {
        []
    }

    private static func decode<Value: Decodable>(_ json: String) throws -> Value {
        try JSONDecoder().decode(Value.self, from: Data(json.utf8))
    }
}
