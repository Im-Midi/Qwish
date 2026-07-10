import Foundation
import QwishCore

enum SmokeError: Error, CustomStringConvertible {
    case failed(String)

    var description: String {
        switch self {
        case .failed(let message): return message
        }
    }
}

@main
struct QwishCoreSmoke {
    static func main() async throws {
        try await testLoginRequestsNativeApiToken()
        try await testRegisterRequestsNativeProfile()
        try await testBearerHeaderIsSentForCurrentUserAndLogout()
        try await testAuthServiceStoresAndDeletesToken()
        try await testAccountDeletionRequests()
        try await testUserFeedbackRequests()
        try await testNativeClientErrorReportRequest()
        try await testNativeGachaPullRequest()
        try await testNativeSetActivePetRequest()
        try await testNativeFriendsAndPrivateMessagesRequests()
        try await testNativeWildEncounterAndCatchRequests()
        try await testNativeWildChallengeAndRetryRequests()
        try await testNativeLearningPathChallengeRequests()
        try await testNativeKnowledgeLadderRequests()
        try await testNativePokedexViewRequest()
        try await testNativeWrongBookRetryRequests()
        try await testNativeDailyLessonAndClaimRequests()
        try await testNativeDungeonLessonRequests()
        try await testNativeCoopDungeonSessionRequests()
        try testIapProductCatalog()
        try await testAppleIAPVerificationRequest()
        print("QwishCoreSmoke passed")
    }

    private static func testLoginRequestsNativeApiToken() async throws {
        let client = makeClient { request in
            try expect(request.url?.path == "/api/login", "login path")
            try expect(request.httpMethod == "POST", "login method")
            try expect(request.value(forHTTPHeaderField: "Authorization") == nil, "login should not send bearer")
            let json = try jsonBody(request)
            try expect(json["phone"] as? String == "13960000001", "login phone")
            try expect(json["password"] as? String == "secret123", "login password")
            try expect(json["client"] as? String == "ios", "login client")
            try expect(json["issueApiToken"] as? Bool == true, "login token flag")
            return jsonResponse("""
            {
              "user": { "id": 7, "username": "native_ios_user", "phone": "13960000001", "role": "student", "mode": "casual", "coins": 0 },
              "csrfToken": "csrf",
              "apiToken": { "token": "qwish_token_1", "tokenType": "Bearer", "expiresAt": "2026-07-04T00:00:00.000Z", "id": "tok-1" }
            }
            """)
        }

        let response = try await client.login(.init(phone: "13960000001", password: "secret123"))
        try expect(response.user.id == 7, "decoded user id")
        try expect(response.apiToken?.tokenType == "Bearer", "decoded token type")
        try expect(response.apiToken?.token == "qwish_token_1", "decoded token")
    }

    private static func testRegisterRequestsNativeProfile() async throws {
        let client = makeClient { request in
            try expect(request.url?.path == "/api/register", "register path")
            try expect(request.httpMethod == "POST", "register method")
            try expect(request.value(forHTTPHeaderField: "Authorization") == nil, "register should not send bearer")
            let json = try jsonBody(request)
            try expect(json["phone"] as? String == "13960000002", "register phone")
            try expect(json["password"] as? String == "secret123", "register password")
            try expect(json["passwordConfirm"] as? String == "secret123", "register password confirmation")
            try expect(json["age"] as? Int == 10, "register age")
            try expect(json["grade"] as? Int == 4, "register grade")
            try expect(json["goal"] as? String == "native profile launch test", "register goal")
            try expect(json["client"] as? String == "ios", "register client")
            try expect(json["issueApiToken"] as? Bool == true, "register token flag")
            return jsonResponse("""
            {
              "user": { "id": 8, "username": "native_ios_registered", "phone": "13960000002", "role": "student", "mode": "casual", "coins": 0 },
              "csrfToken": "csrf",
              "apiToken": { "token": "qwish_token_register", "tokenType": "Bearer", "expiresAt": "2026-07-04T00:00:00.000Z", "id": "tok-register" }
            }
            """)
        }

        let response = try await client.register(.init(
            phone: "13960000002",
            password: "secret123",
            age: 10,
            grade: 4,
            goal: "native profile launch test"
        ))
        try expect(response.user.id == 8, "decoded registered user id")
        try expect(response.apiToken?.token == "qwish_token_register", "decoded register token")
    }

    private static func testBearerHeaderIsSentForCurrentUserAndLogout() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_1", "bearer header")
            if request.url?.path == "/api/me" {
                return jsonResponse("""
                { "user": { "id": 7, "username": "native_ios_user", "phone": "13960000001", "role": "student", "mode": "casual", "coins": 0 }, "csrfToken": "csrf" }
                """)
            }
            return jsonResponse("{ \"ok\": true, \"revokedApiToken\": true }")
        }

        let me = try await client.currentUser(bearerToken: "qwish_token_1")
        try expect(me.user?.username == "native_ios_user", "current user")
        let logout = try await client.logout(bearerToken: "qwish_token_1")
        try expect(logout.revokedApiToken == true, "logout revoked")
        try expect(seenPaths == ["/api/me", "/api/logout"], "request order")
    }

    private static func testAuthServiceStoresAndDeletesToken() async throws {
        let store = QwishInMemoryTokenStore()
        let client = makeClient { request in
            if request.url?.path == "/api/login" {
                return jsonResponse("""
                {
                  "user": { "id": 7, "username": "native_ios_user", "phone": "13960000001", "role": "student", "mode": "casual", "coins": 0 },
                  "csrfToken": "csrf",
                  "apiToken": { "token": "qwish_token_2", "tokenType": "Bearer", "expiresAt": "2026-07-04T00:00:00.000Z", "id": "tok-2" }
                }
                """)
            }
            try expect(request.url?.path == "/api/logout", "auth logout path")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_2", "auth logout bearer")
            return jsonResponse("{ \"ok\": true, \"revokedApiToken\": true }")
        }
        let service = QwishAuthService(apiClient: client, tokenStore: store)

        let user = try await service.login(.init(phone: "13960000001", password: "secret123"))
        try expect(user.username == "native_ios_user", "auth service login user")
        let savedToken = try store.loadToken()
        try expect(savedToken == "qwish_token_2", "auth service stored token")
        try await service.logout()
        let deletedToken = try store.loadToken()
        try expect(deletedToken == nil, "auth service deleted token")
    }

    private static func testAccountDeletionRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_delete", "delete account bearer")
            switch request.url?.path {
            case "/api/user/delete-account/status":
                return jsonResponse("""
                {
                  "ok": true,
                  "status": "active",
                  "retentionDays": 30,
                  "deleteRequestedAt": null,
                  "deleteScheduledPurgeAt": null,
                  "deleteReason": null
                }
                """)
            case "/api/user/delete-account":
                let json = try jsonBody(request)
                try expect(json["reason"] as? String == "review-ready self deletion", "delete reason")
                return jsonResponse("""
                {
                  "ok": true,
                  "status": "delete_requested",
                  "retentionDays": 30,
                  "deleteRequestedAt": "2026-06-04T00:00:00.000Z",
                  "deleteScheduledPurgeAt": "2026-07-04T00:00:00.000Z",
                  "message": "账号删除请求已提交，30 天保留期内可撤销。"
                }
                """)
            case "/api/user/delete-account/cancel":
                return jsonResponse("""
                { "ok": true, "status": "active", "hadRequest": true }
                """)
            default:
                throw SmokeError.failed("unexpected delete account path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_delete")
        let auth = QwishAuthService(apiClient: client, tokenStore: store)

        let status = try await auth.deleteAccountStatus()
        try expect(status?.retentionDays == 30, "delete status retention")
        let requested = try await auth.requestDeleteAccount(reason: "review-ready self deletion")
        try expect(requested.status == "delete_requested", "delete account requested")
        try expect(requested.deleteScheduledPurgeAt == "2026-07-04T00:00:00.000Z", "delete scheduled purge")
        let cancelled = try await auth.cancelDeleteAccount()
        try expect(cancelled.status == "active", "delete account cancelled")
        try expect(seenPaths == [
            "/api/user/delete-account/status",
            "/api/user/delete-account",
            "/api/user/delete-account/cancel",
        ], "delete account request order")
    }

    private static func testUserFeedbackRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_feedback", "feedback bearer")
            switch request.url?.path {
            case "/api/user/feedback/me":
                try expect(request.httpMethod == "GET", "feedback list method")
                return jsonResponse("""
                {
                  "feedbacks": [
                    {
                      "id": 3,
                      "content": "抽卡页面在小屏幕展示不全",
                      "status": "replied",
                      "adminReply": "已收到，正在修复",
                      "createdAt": "2026-06-05T00:00:00.000Z",
                      "repliedAt": "2026-06-05T00:10:00.000Z"
                    }
                  ],
                  "todayRemaining": 1,
                  "dailyLimit": 2
                }
                """)
            case "/api/user/feedback":
                try expect(request.httpMethod == "POST", "feedback create method")
                let json = try jsonBody(request)
                try expect(json["content"] as? String == "商城按钮点不动 & 裂图", "feedback content")
                return jsonResponse("""
                {
                  "ok": true,
                  "feedback": {
                    "id": 4,
                    "content": "商城按钮点不动 &amp; 裂图",
                    "status": "unread",
                    "adminReply": null,
                    "createdAt": "2026-06-05T00:20:00.000Z",
                    "repliedAt": null
                  },
                  "todayRemaining": 0
                }
                """)
            default:
                throw SmokeError.failed("unexpected feedback path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_feedback")
        let auth = QwishAuthService(apiClient: client, tokenStore: store)

        let list = try await auth.userFeedbacks()
        try expect(list?.feedbacks.first?.status == "replied", "feedback list status")
        try expect(list?.feedbacks.first?.adminReply?.contains("正在修复") == true, "feedback list reply")
        try expect(list?.todayRemaining == 1, "feedback list remaining")
        let created = try await auth.createUserFeedback(content: "商城按钮点不动 & 裂图")
        try expect(created.ok == true, "feedback create ok")
        try expect(created.feedback.status == "unread", "feedback create unread")
        try expect(created.feedback.content.contains("&amp;"), "feedback create sanitized content")
        try expect(created.todayRemaining == 0, "feedback create remaining")
        try expect(seenPaths == [
            "/api/user/feedback/me",
            "/api/user/feedback",
        ], "feedback request order")
    }

    private static func testNativeClientErrorReportRequest() async throws {
        let client = makeClient { request in
            try expect(request.url?.path == "/api/client-errors", "client error report path")
            try expect(request.httpMethod == "POST", "client error report method")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_diagnostics", "client error report bearer")
            let json = try jsonBody(request)
            try expect(json["message"] as? String == "iOS native manual diagnostic report", "client error report message")
            try expect(json["source"] as? String == "ios-native-profile", "client error report source")
            try expect(json["url"] as? String == "qwish://native/profile", "client error report url")
            try expect(json["userAgent"] as? String == "QwishNative/iOS SwiftUI", "client error report user agent")
            try expect((json["ts"] as? String)?.isEmpty == false, "client error report timestamp")
            return jsonResponse("{ \"ok\": true }")
        }
        let diagnostics = QwishDiagnosticsService(
            apiClient: client,
            tokenStore: QwishInMemoryTokenStore(token: "qwish_token_diagnostics")
        )

        let ok = await diagnostics.reportClientError(
            message: "iOS native manual diagnostic report",
            stack: "screen=profile",
            url: "qwish://native/profile",
            source: "ios-native-profile"
        )
        try expect(ok == true, "client error report ok")
    }

    private static func testNativeGachaPullRequest() async throws {
        let client = makeClient { request in
            try expect(request.url?.path == "/api/gacha/pull", "gacha pull path")
            try expect(request.httpMethod == "POST", "gacha pull method")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_gacha", "gacha pull bearer")
            let json = try jsonBody(request)
            try expect(json["count"] as? Int == 10, "gacha pull count")
            return jsonResponse("""
            {
              "ok": true,
              "coins": 91,
              "results": [
                {
                  "pokemon": { "id": 1, "displayName": "星火狐", "types": ["fire"], "rarity": "common" },
                  "rarity": "common"
                }
              ],
              "user": {
                "id": 7,
                "username": "native_ios_user",
                "phone": "13960000001",
                "role": "student",
                "mode": "casual",
                "coins": 91,
                "pokemon": [
                  { "instanceId": "gacha-1", "pokemonId": 1, "displayName": "星火狐", "level": 1, "active": true, "source": "gacha" }
                ],
                "bag": []
              }
            }
            """)
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_gacha")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let response = try await game.pullGacha(count: 10)
        try expect(response.ok == true, "gacha pull response ok")
        try expect(response.coins == 91, "gacha pull coins")
        try expect(response.results.first?.pokemon.displayName == "星火狐", "gacha pull result name")
        try expect(response.user.pokemon?.first?.source == "gacha", "gacha pull user pokemon source")
    }

    private static func testNativeSetActivePetRequest() async throws {
        let client = makeClient { request in
            try expect(request.url?.path == "/api/me/active-pet", "active pet path")
            try expect(request.httpMethod == "POST", "active pet method")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_active", "active pet bearer")
            let json = try jsonBody(request)
            try expect(json["instanceId"] as? String == "pet-b", "active pet instance id")
            return jsonResponse("""
            {
              "user": {
                "id": 7,
                "username": "native_ios_user",
                "phone": "13960000001",
                "role": "student",
                "mode": "casual",
                "coins": 91,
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
        let store = QwishInMemoryTokenStore(token: "qwish_token_active")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let response = try await game.setActivePet(instanceId: "pet-b")
        try expect(response.pet.instanceId == "pet-b", "active pet response target")
        try expect(response.user.pokemon?.first(where: { $0.instanceId == "pet-b" })?.active == true, "active pet response user updated")
        try expect(QwishGameDashboard(user: response.user).activePet?.instanceId == "pet-b", "dashboard active pet follows response")
    }

    private static func testNativeFriendsAndPrivateMessagesRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_social", "social bearer")
            switch request.url?.path {
            case "/api/friends":
                try expect(request.httpMethod == "GET", "friends method")
                return jsonResponse("""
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
                  "pending": [
                    {
                      "id": 11,
                      "status": "pending",
                      "direction": "incoming",
                      "user": { "id": 23, "username": "ios_pending", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                      "createdAt": "2026-06-05T00:20:00.000Z",
                      "updatedAt": "2026-06-05T00:20:00.000Z"
                    }
                  ]
                }
                """)
            case "/api/users/search":
                try expect(request.httpMethod == "GET", "user search method")
                try expect(request.url?.query == "q=ios", "user search query")
                return jsonResponse("""
                {
                  "users": [
                    { "id": 24, "username": "ios_new_friend", "schoolId": null, "disabled": false, "pokemonCount": 0 }
                  ],
                  "cooldownMs": 30000
                }
                """)
            case "/api/friends/requests":
                try expect(request.httpMethod == "POST", "friend request method")
                let json = try jsonBody(request)
                try expect(json["targetUserId"] as? Int == 24, "friend request target")
                return jsonResponse("""
                {
                  "request": {
                    "id": 12,
                    "status": "pending",
                    "direction": "outgoing",
                    "user": { "id": 24, "username": "ios_new_friend", "schoolId": null, "disabled": false, "pokemonCount": 0 },
                    "createdAt": "2026-06-05T00:30:00.000Z",
                    "updatedAt": "2026-06-05T00:30:00.000Z"
                  }
                }
                """, status: 201)
            case "/api/friends/requests/11/accept":
                try expect(request.httpMethod == "POST", "friend accept method")
                return jsonResponse("""
                {
                  "friend": {
                    "id": 11,
                    "status": "accepted",
                    "direction": "incoming",
                    "user": { "id": 23, "username": "ios_pending", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                    "createdAt": "2026-06-05T00:20:00.000Z",
                    "updatedAt": "2026-06-05T00:40:00.000Z"
                  }
                }
                """)
            case "/api/friends/requests/12/reject":
                try expect(request.httpMethod == "POST", "friend reject method")
                return jsonResponse("""
                {
                  "request": {
                    "id": 12,
                    "status": "rejected",
                    "direction": "outgoing",
                    "user": { "id": 24, "username": "ios_new_friend", "schoolId": null, "disabled": false, "pokemonCount": 0 },
                    "createdAt": "2026-06-05T00:30:00.000Z",
                    "updatedAt": "2026-06-05T00:45:00.000Z"
                  }
                }
                """)
            case "/api/friends/22/pokemon":
                try expect(request.httpMethod == "GET", "friend pokemon method")
                return jsonResponse("""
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
            case "/api/private/messages/22":
                try expect(request.httpMethod == "GET", "private messages method")
                return jsonResponse("""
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
            case "/api/private/messages":
                try expect(request.httpMethod == "POST", "private message send method")
                let json = try jsonBody(request)
                try expect(json["toUserId"] as? Int == 22, "private message target")
                try expect(json["content"] as? String == "好，一起刷副本", "private message content")
                return jsonResponse("""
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
                """, status: 201)
            case "/api/friends/22":
                try expect(request.httpMethod == "DELETE", "friend delete method")
                return jsonResponse("{ \"ok\": true }")
            default:
                throw SmokeError.failed("unexpected social path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_social")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let friends = try await game.friends()
        try expect(friends.friends.first?.user.username == "ios_friend", "friends response friend")
        try expect(friends.pending?.first?.direction == "incoming", "friends response pending")
        let search = try await game.searchUsers(query: "ios")
        try expect(search.users.first?.id == 24, "user search result")
        let request = try await game.requestFriend(targetUserId: 24)
        try expect(request.request.id == 12, "friend request response")
        let accepted = try await game.acceptFriendRequest(id: 11)
        try expect(accepted.friend?.status == "accepted", "friend accept response")
        let rejected = try await game.rejectFriendRequest(id: 12)
        try expect(rejected.request?.status == "rejected", "friend reject response")
        let pokemon = try await game.friendPokemon(userId: 22)
        try expect(pokemon.readonly == true, "friend pokemon readonly")
        try expect(pokemon.pokemon.first?.canInteract == false, "friend pokemon cannot interact")
        let messages = try await game.privateMessages(friendUserId: 22)
        try expect(messages.messages.first?.content == "一起训练吗？", "private messages response")
        let sent = try await game.sendPrivateMessage(toUserId: 22, content: "好，一起刷副本")
        try expect(sent.message.id == 41, "private message send response")
        let deleted = try await game.deleteFriend(userId: 22)
        try expect(deleted.ok == true, "friend delete response")
        try expect(seenPaths == [
            "/api/friends",
            "/api/users/search",
            "/api/friends/requests",
            "/api/friends/requests/11/accept",
            "/api/friends/requests/12/reject",
            "/api/friends/22/pokemon",
            "/api/private/messages/22",
            "/api/private/messages",
            "/api/friends/22",
        ], "social request order")
    }

    private static func testNativeWildEncounterAndCatchRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_wild", "wild bearer")
            switch request.url?.path {
            case "/api/wild/encounter":
                try expect(request.httpMethod == "GET", "wild encounter method")
                try expect(request.url?.query == "regionId=grassland", "wild encounter region query")
                return jsonResponse("""
                {
                  "mode": "creature",
                  "encounterId": "enc-1",
                  "creature": { "id": 3, "displayName": "月泉鹿", "types": ["water"], "rarity": "common", "fusionOnly": false },
                  "pokemon": { "id": 3, "displayName": "月泉鹿", "types": ["water"], "rarity": "common", "fusionOnly": false },
                  "level": 4,
                  "tier": "common",
                  "tierLabel": "常见",
                  "region": { "id": "grassland", "displayName": "初心草地" },
                  "catchRates": { "poke-ball": 0.6, "great-ball": 0.72 },
                  "requiresBattle": false,
                  "isBaseForm": true,
                  "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }
                }
                """)
            case "/api/wild/catch":
                try expect(request.httpMethod == "POST", "wild catch method")
                let json = try jsonBody(request)
                try expect(json["encounterId"] as? String == "enc-1", "wild catch encounter id")
                try expect(json["ball"] as? String == "poke-ball", "wild catch ball")
                return jsonResponse("""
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
                    "id": 7,
                    "username": "native_ios_user",
                    "phone": "13960000001",
                    "role": "student",
                    "mode": "casual",
                    "coins": 91,
                    "pokemon": [
                      { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 5, "active": true },
                      { "instanceId": "wild-1", "pokemonId": 3, "displayName": "月泉鹿", "level": 4, "active": false, "source": "wild-catch" }
                    ],
                    "bag": [{ "name": "poke-ball", "displayName": "卡牌收服", "qty": 2 }]
                  },
                  "progress": { "currentRegionId": "grassland", "currentNodeId": "grass-1" }
                }
                """)
            default:
                throw SmokeError.failed("unexpected wild path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_wild")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let encounter = try await game.wildEncounter(regionId: "grassland")
        try expect(encounter.encounterId == "enc-1", "wild encounter id")
        try expect(encounter.creature?.displayName == "月泉鹿", "wild encounter creature")
        try expect(encounter.creature?.fusionOnly == false, "wild encounter is not fusion-only")
        let caught = try await game.catchWildEncounter(encounterId: encounter.encounterId, ball: "poke-ball")
        try expect(caught.success == true, "wild catch success")
        try expect(caught.pet?.source == "wild-catch", "wild catch pet source")
        try expect(caught.user.pokemon?.contains(where: { $0.instanceId == "wild-1" }) == true, "wild catch user contains pet")
        try expect(seenPaths == ["/api/wild/encounter", "/api/wild/catch"], "wild request order")
    }

    private static func testNativeWildChallengeAndRetryRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_battle", "wild battle bearer")
            switch request.url?.path {
            case "/api/battle/wild-challenge":
                try expect(request.httpMethod == "POST", "wild challenge method")
                let json = try jsonBody(request)
                try expect(json["encounterId"] as? String == "enc-battle-1", "wild challenge encounter id")
                try expect(json["petInstanceId"] as? String == "pet-a", "wild challenge pet id")
                return jsonResponse("""
                {
                  "mode": "creature",
                  "battle": {
                    "ok": true,
                    "won": true,
                    "canCatch": true,
                    "targetFainted": false,
                    "expGained": 12,
                    "wildHpRatio": 0.2,
                    "turns": [
                      { "turn": 1, "actor": "player", "target": "wild", "actorName": "星火狐", "damage": 18, "effectiveness": 2, "targetHp": 6, "targetMaxHp": 30, "move": { "label": "火花" } }
                    ]
                  },
                  "canCatch": true,
                  "catchRates": { "great-ball": 0.72 },
                  "user": {
                    "id": 7,
                    "username": "native_ios_user",
                    "phone": "13960000001",
                    "role": "student",
                    "mode": "casual",
                    "coins": 91,
                    "pokemon": [
                      { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 12, "active": true }
                    ],
                    "bag": [{ "name": "great-ball", "displayName": "高级捕捉卡", "qty": 2 }]
                  },
                  "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 12, "active": true },
                  "creature": { "id": 33, "displayName": "岩冠兽", "types": ["rock"], "rarity": "rare", "fusionOnly": false }
                }
                """)
            case "/api/battle/wild-retry":
                try expect(request.httpMethod == "POST", "wild retry method")
                return jsonResponse("""
                {
                  "retry": { "date": "2026-06-05", "used": 1, "max": 3, "remaining": 2 },
                  "evolvedChallenge": { "date": "2026-06-05", "failCount": 1, "max": 3, "remaining": 2 },
                  "user": {
                    "id": 7,
                    "username": "native_ios_user",
                    "phone": "13960000001",
                    "role": "student",
                    "mode": "casual",
                    "coins": 91,
                    "pokemon": [
                      { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 12, "active": true }
                    ],
                    "bag": [{ "name": "great-ball", "displayName": "高级捕捉卡", "qty": 2 }]
                  }
                }
                """)
            default:
                throw SmokeError.failed("unexpected wild battle path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_battle")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let challenge = try await game.challengeWildEncounter(encounterId: "enc-battle-1", petInstanceId: "pet-a")
        try expect(challenge.canCatch == true, "wild challenge can catch")
        try expect(challenge.battle?.turns?.first?.move?.label == "火花", "wild challenge turn move")
        try expect(challenge.catchRates?["great-ball"] == 0.72, "wild challenge catch rate")
        let retry = try await game.retryWildBattle()
        try expect(retry.retry.remaining == 2, "wild retry remaining")
        try expect(retry.evolvedChallenge?.failCount == 1, "wild retry evolved status")
        try expect(seenPaths == ["/api/battle/wild-challenge", "/api/battle/wild-retry"], "wild battle request order")
    }

    private static func testNativeLearningPathChallengeRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_learning", "learning bearer")
            switch request.url?.path {
            case "/api/learning/path":
                try expect(request.httpMethod == "GET", "learning path method")
                return jsonResponse("""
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
            case "/api/learning/path/math-add/challenge/start":
                try expect(request.httpMethod == "POST", "path challenge start method")
                let json = try jsonBody(request)
                try expect(json["instanceId"] as? String == "pet-a", "path challenge pet id")
                return jsonResponse("""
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
            case "/api/learning/path/math-add/challenge/answer":
                try expect(request.httpMethod == "POST", "path challenge answer method")
                let json = try jsonBody(request)
                try expect(json["answer"] as? String == "2", "path challenge answer body")
                return jsonResponse("""
                {
                  "correct": true,
                  "correctAnswer": "2",
                  "reward": { "exp": 3, "coins": 1 },
                  "user": {
                    "id": 7,
                    "username": "native_ios_user",
                    "phone": "13960000001",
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
                  "progress": { "index": 1, "count": 1, "correct": 1, "total": 1 },
                  "challenge": { "attemptId": "path-1", "status": "completed", "score": 1, "total": 1, "accuracy": 1, "passCorrect": 1, "passed": true, "completion": { "ok": true, "alreadyCompleted": false, "rewards": { "exp": 12, "item": "exp-candy-s" } } },
                  "path": {
                    "grade": 3,
                    "nextNode": { "id": "english-vocab-color", "title": "颜色词汇", "subject": "english", "chapter": "英语海岸", "order": 2, "status": "available", "challengeCount": 1, "passCorrect": 1 },
                    "nodes": [
                      { "id": "math-add", "title": "加法训练", "subject": "math", "chapter": "数学海岸", "order": 1, "status": "completed", "challengeCount": 1, "passCorrect": 1 }
                    ]
                  }
                }
                """)
            default:
                throw SmokeError.failed("unexpected learning path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_learning")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let path = try await game.learningPath()
        try expect(path.path.nextNode?.id == "math-add", "learning path next node")
        let started = try await game.startPathChallenge(nodeId: "math-add", instanceId: "pet-a")
        try expect(started.question.choices?.contains("2") == true, "path challenge question choices")
        let answered = try await game.answerPathChallenge(nodeId: started.node.id, answer: "2")
        try expect(answered.correct == true, "path answer correct")
        try expect(answered.challenge?.passed == true, "path challenge passed")
        try expect(answered.path?.nodes.first?.status == "completed", "path challenge path updated")
        try expect(seenPaths == [
            "/api/learning/path",
            "/api/learning/path/math-add/challenge/start",
            "/api/learning/path/math-add/challenge/answer",
        ], "learning request order")
    }

    private static func testNativeKnowledgeLadderRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_ladder", "ladder bearer")
            switch request.url?.path {
            case "/api/knowledge-ladder/status":
                try expect(request.httpMethod == "GET", "ladder status method")
                return jsonResponse("""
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
                  "history": [
                    { "at": "2026-06-06T01:00:00.000Z", "date": "2026-06-06", "subject": "math", "questionId": "kl-0", "correct": true, "exp": 15, "total": 1 }
                  ],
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
            case "/api/knowledge-ladder/next":
                try expect(request.httpMethod == "POST", "ladder next method")
                let json = try jsonBody(request)
                try expect(json["subject"] as? String == "math", "ladder next subject")
                return jsonResponse("""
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
            case "/api/knowledge-ladder/answer":
                try expect(request.httpMethod == "POST", "ladder answer method")
                let json = try jsonBody(request)
                try expect(json["questionId"] as? String == "kl-1", "ladder answer question id")
                try expect(json["choice"] as? String == "B", "ladder answer choice")
                try expect(json["fingerprint"] as? String == "fp-1", "ladder answer fingerprint")
                try expect(json["answerToken"] as? String == "tok-1", "ladder answer token")
                return jsonResponse("""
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
            default:
                throw SmokeError.failed("unexpected ladder path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_ladder")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let status = try await game.knowledgeLadderStatus()
        try expect(status.isOpen == true, "ladder status open")
        try expect(status.coasts.first?.key == "math", "ladder status coast")
        try expect(status.bySubject?["math"]?.progress == 7, "ladder subject progress")
        let question = try await game.nextKnowledgeLadderQuestion(subject: "math")
        try expect(question.id == "kl-1", "ladder question id")
        try expect(question.fingerprint == "fp-1", "ladder question fingerprint")
        let answer = try await game.answerKnowledgeLadderQuestion(
            questionId: question.id,
            choice: "B",
            fingerprint: question.fingerprint,
            answerToken: question.answerToken
        )
        try expect(answer.correct == true, "ladder answer correct")
        try expect(answer.expGained == 15, "ladder answer exp")
        try expect(seenPaths == [
            "/api/knowledge-ladder/status",
            "/api/knowledge-ladder/next",
            "/api/knowledge-ladder/answer",
        ], "ladder request order")
    }

    private static func testIapProductCatalog() throws {
        try expect(QwishIAPProductID.membershipV1 == "com.qwish.membership.v1", "membership v1 product id")
        try expect(QwishIAPProductID.membershipV2 == "com.qwish.membership.v2", "membership v2 product id")
        try expect(QwishIAPProductID.membershipV3 == "com.qwish.membership.v3", "membership v3 product id")
        try expect(QwishIAPProductID.coinPack(100) == "com.qwish.coin_pack.100", "coin pack product id")
        try expect(QwishIAPProductID.starShopSet("common") == "com.qwish.starshop.set.common", "star shop product id")
        try expect(QwishIAPProductID.renameCard == "com.qwish.item.rename_card", "rename card product id")
        try expect(QwishIAPProductID.requiredLaunchProductIDs.contains(QwishIAPProductID.membershipV1), "launch product ids membership")
        try expect(QwishIAPProductID.requiredLaunchProductIDs.contains(QwishIAPProductID.renameCard), "launch product ids rename card")
    }

    private static func testNativePokedexViewRequest() async throws {
        let client = makeClient { request in
            try expect(request.url?.path == "/api/pokedex", "pokedex view path")
            try expect(request.httpMethod == "GET", "pokedex view method")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_dex", "pokedex view bearer")
            return jsonResponse("""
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
                }
              ]
            }
            """)
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_dex")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let response = try await game.pokedexView()
        try expect(response.summary.seenCount == 2, "pokedex view seen count")
        try expect(response.summary.caughtCount == 1, "pokedex view caught count")
        try expect(response.summary.total == 438, "pokedex view total")
        try expect(response.entries.first?.pokemon.displayName == "星火狐", "pokedex view entry name")
        try expect(response.entries.first?.pokemon.totalStats == 318, "pokedex view total stats")
        try expect(response.entries.first?.caught == true, "pokedex view caught state")
    }

    private static func testNativeWrongBookRetryRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_wrongbook", "wrongbook bearer")
            switch request.url?.path {
            case "/api/wrongbook":
                try expect(request.httpMethod == "GET", "wrongbook method")
                return jsonResponse("""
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
            case "/api/wrongbook/retry":
                try expect(request.httpMethod == "POST", "wrongbook retry method")
                let json = try jsonBody(request)
                try expect(json["id"] as? String == "wrong-1", "wrongbook retry id")
                try expect(json["index"] as? Int == 0, "wrongbook retry index")
                try expect(json["instanceId"] as? String == "pet-a", "wrongbook retry active pet")
                return jsonResponse("""
                {
                  "sessionId": "review-1",
                  "mode": "wrongbook-review",
                  "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
                  "question": { "questionId": "review-q-1", "type": "single-choice", "prompt": "计算：1 + 2 = ?", "choices": ["2", "3", "4", "5"], "subject": "math", "difficulty": 1, "knowledgePoint": "math.arithmetic.add" },
                  "progress": { "index": 0, "count": 3, "correct": 0, "total": 3 },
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
            case "/api/lesson/answer":
                try expect(request.httpMethod == "POST", "lesson answer method")
                let json = try jsonBody(request)
                try expect(json["answer"] as? String == "3", "lesson answer body")
                return jsonResponse("""
                {
                  "correct": true,
                  "correctAnswer": "3",
                  "reward": { "exp": 3, "coins": 1 },
                  "user": {
                    "id": 7,
                    "username": "native_ios_user",
                    "phone": "13960000001",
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
                  "progress": { "index": 1, "count": 3, "correct": 1, "total": 3 }
                }
                """)
            default:
                throw SmokeError.failed("unexpected wrongbook path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_wrongbook")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let wrongBook = try await game.wrongBook()
        try expect(wrongBook.wrongBook.first?.itemId == "wrong-1", "wrongbook item id")
        try expect(wrongBook.wrongBook.first?.answer == "2", "wrongbook item answer")
        let retry = try await game.retryWrongBookItem(id: "wrong-1", index: 0, instanceId: "pet-a")
        try expect(retry.sessionId == "review-1", "wrongbook retry session")
        try expect(retry.question.prompt.contains("1 + 2") == true, "wrongbook retry question")
        let answer = try await game.answerLesson(answer: "3")
        try expect(answer.correct == true, "wrongbook lesson answer correct")
        try expect(answer.nextQuestion?.prompt.contains("2 + 2") == true, "wrongbook lesson next question")
        try expect(seenPaths == ["/api/wrongbook", "/api/wrongbook/retry", "/api/lesson/answer"], "wrongbook request order")
    }

    private static func testNativeDailyLessonAndClaimRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_daily", "daily bearer")
            switch request.url?.path {
            case "/api/daily":
                try expect(request.httpMethod == "GET", "daily status method")
                return jsonResponse("""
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
            case "/api/lesson/start":
                try expect(request.httpMethod == "POST", "daily lesson start method")
                let json = try jsonBody(request)
                try expect(json["subject"] as? String == "math", "daily lesson subject")
                try expect(json["difficulty"] as? Int == 2, "daily lesson difficulty")
                try expect(json["count"] as? Int == 5, "daily lesson count")
                try expect(json["instanceId"] as? String == "pet-a", "daily lesson active pet")
                return jsonResponse("""
                {
                  "sessionId": "lesson-1",
                  "pet": { "instanceId": "pet-a", "pokemonId": 1, "displayName": "星火狐", "level": 6, "active": true },
                  "question": { "questionId": "lesson-q-1", "type": "single-choice", "prompt": "计算：4 + 4 = ?", "choices": ["6", "7", "8", "9"], "subject": "math", "difficulty": 2, "knowledgePoint": "math.arithmetic.add" },
                  "progress": { "index": 0, "count": 5, "correct": 0, "total": 5 }
                }
                """)
            case "/api/lesson/answer":
                try expect(request.httpMethod == "POST", "daily lesson answer method")
                let json = try jsonBody(request)
                try expect(json["answer"] as? String == "8", "daily lesson answer body")
                return jsonResponse("""
                {
                  "correct": true,
                  "correctAnswer": "8",
                  "reward": { "exp": 3, "coins": 1 },
                  "user": {
                    "id": 7,
                    "username": "native_ios_user",
                    "phone": "13960000001",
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
                  "progress": { "index": 5, "count": 5, "correct": 5, "total": 5 }
                }
                """)
            case "/api/daily/claim":
                try expect(request.httpMethod == "POST", "daily claim method")
                return jsonResponse("""
                {
                  "user": {
                    "id": 7,
                    "username": "native_ios_user",
                    "phone": "13960000001",
                    "role": "student",
                    "mode": "casual",
                    "coins": 93,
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
            default:
                throw SmokeError.failed("unexpected daily path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_daily")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let daily = try await game.dailyStatus()
        try expect(daily.daily.answered == 9, "daily answered")
        try expect(daily.daily.goals.correct == 8, "daily correct goal")
        let lesson = try await game.startLesson(subject: "math", difficulty: 2, count: 5, instanceId: "pet-a")
        try expect(lesson.sessionId == "lesson-1", "daily lesson session")
        try expect(lesson.question.prompt.contains("4 + 4") == true, "daily lesson question")
        let answer = try await game.answerLesson(answer: "8")
        try expect(answer.done == true, "daily lesson done")
        try expect(answer.progress.correct == 5, "daily lesson progress")
        let claim = try await game.claimDailyReward()
        try expect(claim.claim.ok == true, "daily claim ok")
        try expect(claim.claim.rewards.items.map(\.name) == ["exp-candy-m", "great-ball"], "daily claim rewards")
        try expect(seenPaths == ["/api/daily", "/api/lesson/start", "/api/lesson/answer", "/api/daily/claim"], "daily request order")
    }

    private static func testNativeDungeonLessonRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_dungeon", "dungeon bearer")
            switch request.url?.path {
            case "/api/dungeons":
                try expect(request.httpMethod == "GET", "dungeon list method")
                return jsonResponse("""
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
            case "/api/dungeons/start":
                try expect(request.httpMethod == "POST", "dungeon start method")
                let json = try jsonBody(request)
                try expect(json["dungeonId"] as? String == "math-forest", "dungeon start id")
                try expect(json["instanceId"] as? String == "pet-a", "dungeon start active pet")
                return jsonResponse("""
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
            case "/api/lesson/answer":
                try expect(request.httpMethod == "POST", "dungeon answer method")
                let json = try jsonBody(request)
                try expect(json["answer"] as? String == "8", "dungeon answer body")
                return jsonResponse("""
                {
                  "correct": true,
                  "correctAnswer": "8",
                  "reward": { "exp": 3, "coins": 1 },
                  "completionReward": { "item": "exp-candy-s", "reason": "副本通关奖励", "bonus": null },
                  "user": {
                    "id": 7,
                    "username": "native_ios_user",
                    "phone": "13960000001",
                    "role": "student",
                    "mode": "casual",
                    "coins": 94,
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
            default:
                throw SmokeError.failed("unexpected dungeon path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_dungeon")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let dungeons = try await game.dungeons()
        try expect(dungeons.grade == 3, "dungeon grade")
        try expect(dungeons.dungeons.first?.id == "math-forest", "dungeon list id")
        let started = try await game.startDungeon(dungeonId: "math-forest", instanceId: "pet-a")
        try expect(started.mode == "dungeon", "dungeon start mode")
        try expect(started.question.prompt.contains("4 + 4") == true, "dungeon question")
        let answer = try await game.answerLesson(answer: "8")
        try expect(answer.done == true, "dungeon lesson done")
        try expect(answer.completionReward?.item == "exp-candy-s", "dungeon completion reward")
        try expect(seenPaths == ["/api/dungeons", "/api/dungeons/start", "/api/lesson/answer"], "dungeon request order")
    }

    private static func testNativeCoopDungeonSessionRequests() async throws {
        var seenPaths: [String] = []
        let client = makeClient { request in
            seenPaths.append(request.url?.path ?? "")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_coop", "coop bearer")
            switch request.url?.path {
            case "/api/coop/dungeons/sessions":
                if request.httpMethod == "GET" {
                    return jsonResponse("""
                    {
                      "sessions": [
                        {
                          "id": "coop-1",
                          "status": "ready",
                          "dungeon": { "id": "math-forest", "name": "数学森林", "subject": "math", "subjectLabel": "数学", "difficulty": 3, "count": 6, "rewardItem": "exp-candy-s" },
                          "host": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                          "partner": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
                          "createdAt": "2026-06-05T00:00:00.000Z",
                          "updatedAt": "2026-06-05T00:05:00.000Z",
                          "expiresAt": "2026-06-05T01:00:00.000Z",
                          "joinedAt": "2026-06-05T00:05:00.000Z",
                          "startedAt": null,
                          "cancelledAt": null,
                          "completedAt": null,
                          "result": null,
                          "permissions": { "canJoin": false, "canStart": true, "canCancel": true, "canSubmitResult": false }
                        }
                      ]
                    }
                    """)
                }
                try expect(request.httpMethod == "POST", "coop invite method")
                let json = try jsonBody(request)
                try expect(json["friendUserId"] as? Int == 22, "coop invite friend")
                try expect(json["dungeonId"] as? String == "math-forest", "coop invite dungeon")
                return jsonResponse("""
                {
                  "session": {
                    "id": "coop-2",
                    "status": "invited",
                    "dungeon": { "id": "math-forest", "name": "数学森林", "subject": "math", "subjectLabel": "数学", "difficulty": 3, "count": 6, "rewardItem": "exp-candy-s" },
                    "host": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                    "partner": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
                    "createdAt": "2026-06-05T00:10:00.000Z",
                    "updatedAt": "2026-06-05T00:10:00.000Z",
                    "expiresAt": "2026-06-05T01:10:00.000Z",
                    "permissions": { "canJoin": false, "canStart": false, "canCancel": true, "canSubmitResult": false }
                  }
                }
                """, status: 201)
            case "/api/coop/dungeons/sessions/coop-1":
                try expect(request.httpMethod == "GET", "coop detail method")
                return jsonResponse("""
                {
                  "session": {
                    "id": "coop-1",
                    "status": "ready",
                    "dungeon": { "id": "math-forest", "name": "数学森林", "subject": "math", "subjectLabel": "数学", "difficulty": 3, "count": 6, "rewardItem": "exp-candy-s" },
                    "host": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                    "partner": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
                    "createdAt": "2026-06-05T00:00:00.000Z",
                    "updatedAt": "2026-06-05T00:05:00.000Z",
                    "expiresAt": "2026-06-05T01:00:00.000Z",
                    "permissions": { "canJoin": false, "canStart": true, "canCancel": true, "canSubmitResult": false }
                  }
                }
                """)
            case "/api/coop/dungeons/sessions/coop-2/join":
                try expect(request.httpMethod == "POST", "coop join method")
                return jsonResponse("""
                {
                  "session": {
                    "id": "coop-2",
                    "status": "ready",
                    "dungeon": { "id": "math-forest", "name": "数学森林", "subject": "math", "subjectLabel": "数学", "difficulty": 3, "count": 6, "rewardItem": "exp-candy-s" },
                    "host": { "id": 23, "username": "ios_host", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                    "partner": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                    "joinedAt": "2026-06-05T00:12:00.000Z",
                    "updatedAt": "2026-06-05T00:12:00.000Z",
                    "expiresAt": "2026-06-05T01:10:00.000Z",
                    "permissions": { "canJoin": false, "canStart": false, "canCancel": true, "canSubmitResult": false }
                  }
                }
                """)
            case "/api/coop/dungeons/sessions/coop-1/start":
                try expect(request.httpMethod == "POST", "coop start method")
                return jsonResponse("""
                {
                  "session": {
                    "id": "coop-1",
                    "status": "in-progress",
                    "dungeon": { "id": "math-forest", "name": "数学森林", "subject": "math", "subjectLabel": "数学", "difficulty": 3, "count": 6, "rewardItem": "exp-candy-s" },
                    "host": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                    "partner": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
                    "startedAt": "2026-06-05T00:15:00.000Z",
                    "updatedAt": "2026-06-05T00:15:00.000Z",
                    "expiresAt": "2026-06-05T01:00:00.000Z",
                    "permissions": { "canJoin": false, "canStart": false, "canCancel": true, "canSubmitResult": true }
                  }
                }
                """)
            case "/api/coop/dungeons/sessions/coop-1/results":
                try expect(request.httpMethod == "POST", "coop result method")
                let json = try jsonBody(request)
                try expect(json["correct"] as? Int == 5, "coop result correct")
                try expect(json["total"] as? Int == 6, "coop result total")
                try expect(json["petInstanceId"] as? String == "pet-a", "coop result pet")
                return jsonResponse("""
                {
                  "session": {
                    "id": "coop-1",
                    "status": "completed",
                    "dungeon": { "id": "math-forest", "name": "数学森林", "subject": "math", "subjectLabel": "数学", "difficulty": 3, "count": 6, "rewardItem": "exp-candy-s" },
                    "host": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                    "partner": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
                    "completedAt": "2026-06-05T00:20:00.000Z",
                    "updatedAt": "2026-06-05T00:20:00.000Z",
                    "expiresAt": "2026-06-05T01:00:00.000Z",
                    "result": {
                      "completedByUserId": 7,
                      "submissions": [
                        { "user": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 }, "correct": 5, "total": 6, "accuracy": 0.8333, "petInstanceId": "pet-a", "submittedAt": "2026-06-05T00:20:00.000Z" }
                      ],
                      "rewards": [{ "userId": 7, "petInstanceId": "pet-a", "exp": 28, "friendship": 2, "awardedAt": "2026-06-05T00:20:00.000Z" }],
                      "summary": { "totalCorrect": 5, "totalQuestions": 6, "accuracy": 0.8333 }
                    },
                    "permissions": { "canJoin": false, "canStart": false, "canCancel": false, "canSubmitResult": false }
                  },
                  "reward": { "userId": 7, "petInstanceId": "pet-a", "exp": 28, "friendship": 2, "awardedAt": "2026-06-05T00:20:00.000Z" }
                }
                """)
            case "/api/coop/dungeons/sessions/coop-2/cancel":
                try expect(request.httpMethod == "POST", "coop cancel method")
                return jsonResponse("""
                {
                  "session": {
                    "id": "coop-2",
                    "status": "cancelled",
                    "dungeon": { "id": "math-forest", "name": "数学森林", "subject": "math", "subjectLabel": "数学", "difficulty": 3, "count": 6, "rewardItem": "exp-candy-s" },
                    "host": { "id": 7, "username": "native_ios_user", "schoolId": null, "disabled": false, "pokemonCount": 1 },
                    "partner": { "id": 22, "username": "ios_friend", "schoolId": null, "disabled": false, "pokemonCount": 2 },
                    "cancelledAt": "2026-06-05T00:21:00.000Z",
                    "updatedAt": "2026-06-05T00:21:00.000Z",
                    "expiresAt": "2026-06-05T01:10:00.000Z",
                    "permissions": { "canJoin": false, "canStart": false, "canCancel": false, "canSubmitResult": false }
                  }
                }
                """)
            default:
                throw SmokeError.failed("unexpected coop path")
            }
        }
        let store = QwishInMemoryTokenStore(token: "qwish_token_coop")
        let game = QwishGameService(apiClient: client, tokenStore: store)

        let sessions = try await game.coopDungeonSessions()
        try expect(sessions.sessions.first?.permissions?.canStart == true, "coop list permission")
        let invited = try await game.inviteCoopDungeon(friendUserId: 22, dungeonId: "math-forest")
        try expect(invited.session.status == "invited", "coop invite status")
        let detail = try await game.coopDungeonSession(id: "coop-1")
        try expect(detail.session.dungeon.id == "math-forest", "coop detail dungeon")
        let joined = try await game.joinCoopDungeonSession(id: "coop-2")
        try expect(joined.session.status == "ready", "coop join ready")
        let started = try await game.startCoopDungeonSession(id: "coop-1")
        try expect(started.session.permissions?.canSubmitResult == true, "coop start submit permission")
        let result = try await game.submitCoopDungeonResult(sessionId: "coop-1", correct: 5, total: 6, petInstanceId: "pet-a")
        try expect(result.session.status == "completed", "coop result completed")
        try expect(result.reward?.exp == 28, "coop result reward")
        let cancelled = try await game.cancelCoopDungeonSession(id: "coop-2")
        try expect(cancelled.session.status == "cancelled", "coop cancel status")
        try expect(seenPaths == [
            "/api/coop/dungeons/sessions",
            "/api/coop/dungeons/sessions",
            "/api/coop/dungeons/sessions/coop-1",
            "/api/coop/dungeons/sessions/coop-2/join",
            "/api/coop/dungeons/sessions/coop-1/start",
            "/api/coop/dungeons/sessions/coop-1/results",
            "/api/coop/dungeons/sessions/coop-2/cancel",
        ], "coop request order")
    }

    private static func testAppleIAPVerificationRequest() async throws {
        let client = makeClient { request in
            try expect(request.url?.path == "/api/payment/callback/apple-iap", "apple iap callback path")
            try expect(request.httpMethod == "POST", "apple iap callback method")
            try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer qwish_token_iap", "apple iap bearer")
            let json = try jsonBody(request)
            try expect(json["orderId"] as? String == "ORD-IOS-1", "apple iap order id")
            try expect(json["signedTransactionInfo"] as? String == "signed-jws", "apple iap signed transaction")
            try expect(json["transactionId"] as? String == "tx-1", "apple iap transaction id")
            return jsonResponse("""
            {
              "ok": true,
              "orderId": "ORD-IOS-1",
              "transactionId": "tx-1",
              "productId": "com.qwish.membership.v1",
              "provider": "apple-iap"
            }
            """)
        }

        let response = try await client.verifyAppleIAP(
            orderId: "ORD-IOS-1",
            productId: "com.qwish.membership.v1",
            transactionId: "tx-1",
            originalTransactionId: "original-tx-1",
            signedTransactionInfo: "signed-jws",
            bearerToken: "qwish_token_iap"
        )
        try expect(response.ok == true, "apple iap verification ok")
        try expect(response.productId == "com.qwish.membership.v1", "apple iap product id")
        try expect(response.provider == "apple-iap", "apple iap provider")
    }

    private static func makeClient(handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data)) -> QwishAPIClient {
        MockURLProtocol.handler = handler
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        let session = URLSession(configuration: config)
        return QwishAPIClient(
            configuration: QwishAPIConfiguration(baseURL: URL(string: "https://qwish.test")!),
            session: session
        )
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        if !condition() { throw SmokeError.failed(message) }
    }

    private static func jsonBody(_ request: URLRequest) throws -> [String: Any] {
        guard let data = request.httpBody ?? readBodyStream(request.httpBodyStream),
              let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw SmokeError.failed("missing JSON request body")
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

private final class MockURLProtocol: URLProtocol {
    static var handler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool {
        true
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    override func startLoading() {
        guard let handler = Self.handler else {
            client?.urlProtocol(self, didFailWithError: SmokeError.failed("missing handler"))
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
