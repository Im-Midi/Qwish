import Foundation

public struct QwishGameDashboard: Equatable {
    public let user: QwishUser
    public let activePet: QwishOwnedPet?
    public let bagCount: Int

    public init(user: QwishUser) {
        self.user = user
        self.activePet = user.pokemon?.first(where: { $0.active == true }) ?? user.pokemon?.first
        self.bagCount = (user.bag ?? []).reduce(0) { total, item in
            total + max(0, item.qty ?? 0)
        }
    }
}

public final class QwishGameService {
    private let apiClient: QwishAPIClient
    private let tokenStore: QwishTokenStore

    public init(apiClient: QwishAPIClient, tokenStore: QwishTokenStore) {
        self.apiClient = apiClient
        self.tokenStore = tokenStore
    }

    public func dashboard() async throws -> QwishGameDashboard? {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            return nil
        }
        guard let user = try await apiClient.currentUser(bearerToken: token).user else {
            return nil
        }
        return QwishGameDashboard(user: user)
    }

    public func pokedex() async throws -> [QwishPokemonSummary] {
        try await apiClient.send(path: "/api/pokemon", method: .get, body: EmptyBody?.none)
    }

    public func pokedexView() async throws -> QwishPokedexResponse {
        try await authenticatedGet(path: "/api/pokedex")
    }

    public func wildState() async throws -> QwishWildStateResponse {
        try await authenticatedGet(path: "/api/wild/state")
    }

    public func wildEncounter(regionId: String?) async throws -> QwishWildEncounterResponse {
        let trimmedRegionId = regionId?.trimmingCharacters(in: .whitespacesAndNewlines)
        let path: String
        if let trimmedRegionId, !trimmedRegionId.isEmpty {
            let encoded = trimmedRegionId.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? trimmedRegionId
            path = "/api/wild/encounter?regionId=\(encoded)"
        } else {
            path = "/api/wild/encounter"
        }
        return try await authenticatedGet(path: path)
    }

    public func catchWildEncounter(encounterId: String, ball: String) async throws -> QwishWildCatchResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/wild/catch",
            method: .post,
            bearerToken: token,
            body: QwishWildCatchRequest(encounterId: encounterId, ball: ball)
        )
    }

    public func challengeWildEncounter(encounterId: String, petInstanceId: String) async throws -> QwishWildChallengeResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/battle/wild-challenge",
            method: .post,
            bearerToken: token,
            body: QwishWildChallengeRequest(encounterId: encounterId, petInstanceId: petInstanceId)
        )
    }

    public func retryWildBattle() async throws -> QwishWildRetryResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/battle/wild-retry",
            method: .post,
            bearerToken: token,
            body: EmptyBody()
        )
    }

    public func learningPath() async throws -> QwishLearningPathResponse {
        try await authenticatedGet(path: "/api/learning/path")
    }

    public func startPathChallenge(nodeId: String, instanceId: String?) async throws -> QwishPathChallengeStartResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        let encodedNodeId = nodeId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? nodeId
        return try await apiClient.send(
            path: "/api/learning/path/\(encodedNodeId)/challenge/start",
            method: .post,
            bearerToken: token,
            body: QwishStartPathChallengeRequest(instanceId: instanceId)
        )
    }

    public func answerPathChallenge(nodeId: String, answer: String) async throws -> QwishPathChallengeAnswerResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        let encodedNodeId = nodeId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? nodeId
        return try await apiClient.send(
            path: "/api/learning/path/\(encodedNodeId)/challenge/answer",
            method: .post,
            bearerToken: token,
            body: QwishAnswerPathChallengeRequest(answer: answer)
        )
    }

    public func knowledgeLadderStatus() async throws -> QwishKnowledgeLadderStatusResponse {
        try await authenticatedGet(path: "/api/knowledge-ladder/status")
    }

    public func nextKnowledgeLadderQuestion(subject: String) async throws -> QwishKnowledgeLadderQuestionResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/knowledge-ladder/next",
            method: .post,
            bearerToken: token,
            body: QwishKnowledgeLadderNextRequest(subject: subject)
        )
    }

    public func answerKnowledgeLadderQuestion(
        questionId: String,
        choice: String,
        fingerprint: String?,
        answerToken: String?
    ) async throws -> QwishKnowledgeLadderAnswerResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/knowledge-ladder/answer",
            method: .post,
            bearerToken: token,
            body: QwishKnowledgeLadderAnswerRequest(
                questionId: questionId,
                choice: choice,
                fingerprint: fingerprint,
                answerToken: answerToken
            )
        )
    }

    public func wrongBook() async throws -> QwishWrongBookResponse {
        try await authenticatedGet(path: "/api/wrongbook")
    }

    public func retryWrongBookItem(id: String?, index: Int?, instanceId: String?) async throws -> QwishWrongBookRetryResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/wrongbook/retry",
            method: .post,
            bearerToken: token,
            body: QwishWrongBookRetryRequest(id: id, index: index, instanceId: instanceId)
        )
    }

    public func answerLesson(answer: String) async throws -> QwishLessonAnswerResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/lesson/answer",
            method: .post,
            bearerToken: token,
            body: QwishLessonAnswerRequest(answer: answer)
        )
    }

    public func dailyStatus() async throws -> QwishDailyStatusResponse {
        try await authenticatedGet(path: "/api/daily")
    }

    public func dungeons() async throws -> QwishDungeonsResponse {
        try await authenticatedGet(path: "/api/dungeons")
    }

    public func startDungeon(dungeonId: String, instanceId: String?) async throws -> QwishDungeonStartResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/dungeons/start",
            method: .post,
            bearerToken: token,
            body: QwishDungeonStartRequest(dungeonId: dungeonId, instanceId: instanceId)
        )
    }

    public func coopDungeonSessions() async throws -> QwishCoopDungeonSessionsResponse {
        try await authenticatedGet(path: "/api/coop/dungeons/sessions")
    }

    public func inviteCoopDungeon(friendUserId: Int, dungeonId: String, expiresInMinutes: Int? = nil) async throws -> QwishCoopDungeonSessionResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/coop/dungeons/sessions",
            method: .post,
            bearerToken: token,
            body: QwishCoopDungeonInviteRequest(
                friendUserId: friendUserId,
                dungeonId: dungeonId,
                expiresInMinutes: expiresInMinutes
            )
        )
    }

    public func coopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        let encodedId = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
        return try await authenticatedGet(path: "/api/coop/dungeons/sessions/\(encodedId)")
    }

    public func joinCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        try await postCoopSessionAction(id: id, action: "join")
    }

    public func cancelCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        try await postCoopSessionAction(id: id, action: "cancel")
    }

    public func startCoopDungeonSession(id: String) async throws -> QwishCoopDungeonSessionResponse {
        try await postCoopSessionAction(id: id, action: "start")
    }

    public func submitCoopDungeonResult(sessionId: String, correct: Int, total: Int, petInstanceId: String?) async throws -> QwishCoopDungeonResultResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        let encodedId = sessionId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? sessionId
        return try await apiClient.send(
            path: "/api/coop/dungeons/sessions/\(encodedId)/results",
            method: .post,
            bearerToken: token,
            body: QwishCoopDungeonResultRequest(correct: correct, total: total, petInstanceId: petInstanceId)
        )
    }

    public func startLesson(subject: String, difficulty: Int, count: Int, instanceId: String?) async throws -> QwishLessonStartResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/lesson/start",
            method: .post,
            bearerToken: token,
            body: QwishLessonStartRequest(
                subject: subject,
                difficulty: difficulty,
                count: count,
                instanceId: instanceId
            )
        )
    }

    public func claimDailyReward() async throws -> QwishDailyClaimResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/daily/claim",
            method: .post,
            bearerToken: token,
            body: EmptyBody()
        )
    }

    public func gachaInfo() async throws -> QwishGachaInfoResponse {
        try await authenticatedGet(path: "/api/gacha/info")
    }

    public func pullGacha(count: Int) async throws -> QwishGachaPullResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/gacha/pull",
            method: .post,
            bearerToken: token,
            body: QwishGachaPullRequest(count: count)
        )
    }

    public func setActivePet(instanceId: String) async throws -> QwishSetActivePetResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/me/active-pet",
            method: .post,
            bearerToken: token,
            body: QwishSetActivePetRequest(instanceId: instanceId)
        )
    }

    public func starShopProducts() async throws -> QwishStarShopProductsResponse {
        try await apiClient.send(path: "/api/star-shop/products", method: .get, body: EmptyBody?.none)
    }

    public func friends() async throws -> QwishFriendsResponse {
        try await authenticatedGet(path: "/api/friends")
    }

    public func searchUsers(query: String) async throws -> QwishUserSearchResponse {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let encoded = trimmed.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? trimmed
        return try await authenticatedGet(path: "/api/users/search?q=\(encoded)")
    }

    public func requestFriend(targetUserId: Int) async throws -> QwishFriendRequestResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/friends/requests",
            method: .post,
            bearerToken: token,
            body: QwishFriendRequestRequest(targetUserId: targetUserId)
        )
    }

    public func acceptFriendRequest(id: Int) async throws -> QwishFriendActionResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/friends/requests/\(id)/accept",
            method: .post,
            bearerToken: token,
            body: EmptyBody()
        )
    }

    public func rejectFriendRequest(id: Int) async throws -> QwishFriendActionResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/friends/requests/\(id)/reject",
            method: .post,
            bearerToken: token,
            body: EmptyBody()
        )
    }

    public func deleteFriend(userId: Int) async throws -> QwishFriendActionResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/friends/\(userId)",
            method: .delete,
            bearerToken: token,
            body: EmptyBody?.none
        )
    }

    public func friendPokemon(userId: Int) async throws -> QwishFriendPokemonResponse {
        try await authenticatedGet(path: "/api/friends/\(userId)/pokemon")
    }

    public func privateMessages(friendUserId: Int) async throws -> QwishPrivateMessagesResponse {
        try await authenticatedGet(path: "/api/private/messages/\(friendUserId)")
    }

    public func sendPrivateMessage(toUserId: Int, content: String) async throws -> QwishPrivateMessageSendResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(
            path: "/api/private/messages",
            method: .post,
            bearerToken: token,
            body: QwishPrivateMessageRequest(toUserId: toUserId, content: content)
        )
    }

    private func authenticatedGet<Response: Decodable>(path: String) async throws -> Response {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        return try await apiClient.send(path: path, method: .get, bearerToken: token, body: EmptyBody?.none)
    }

    private func postCoopSessionAction(id: String, action: String) async throws -> QwishCoopDungeonSessionResponse {
        guard let token = try tokenStore.loadToken(), !token.isEmpty else {
            throw QwishAPIError.missingNativeToken
        }
        let encodedId = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
        return try await apiClient.send(
            path: "/api/coop/dungeons/sessions/\(encodedId)/\(action)",
            method: .post,
            bearerToken: token,
            body: EmptyBody()
        )
    }
}
