import Foundation

public struct QwishAPIConfiguration: Equatable {
    public var baseURL: URL
    public var timeout: TimeInterval

    public init(baseURL: URL, timeout: TimeInterval = 30) {
        self.baseURL = baseURL
        self.timeout = timeout
    }
}

public struct QwishMembership: Codable, Equatable {
    public let tier: String
    public let expiresAt: String?
    public let autoRenew: Bool?
    public let purchasedAt: String?
}

public struct QwishUser: Codable, Equatable {
    public let id: Int
    public let username: String
    public let phone: String?
    public let role: String?
    public let mode: String?
    public let coins: Int?
    public let membership: QwishMembership?
    public let pokemon: [QwishOwnedPet]?
    public let bag: [QwishBagItem]?
    public let pokedexSummary: QwishPokedexSummary?
}

public struct QwishOwnedPet: Codable, Equatable, Identifiable {
    public var id: String { instanceId ?? String(pokemonId) }

    public let instanceId: String?
    public let pokemonId: Int
    public let nickname: String?
    public let displayName: String?
    public let level: Int?
    public let active: Bool?
    public let stars: Int?
    public let source: String?
}

public struct QwishBagItem: Codable, Equatable, Identifiable {
    public var id: String { name }

    public let name: String
    public let displayName: String?
    public let category: String?
    public let qty: Int?
    public let sprite: String?
    public let effect: String?
}

public struct QwishPokedexSummary: Codable, Equatable {
    public let owned: Int?
    public let total: Int?
    public let completionRate: Double?
}

public struct QwishPokemonSummary: Codable, Equatable, Identifiable {
    public let id: Int
    public let name: String?
    public let displayName: String?
    public let types: [String]?
    public let rarity: String?
    public let totalStats: Int?

    public init(
        id: Int,
        name: String? = nil,
        displayName: String? = nil,
        types: [String]? = nil,
        rarity: String? = nil,
        totalStats: Int? = nil
    ) {
        self.id = id
        self.name = name
        self.displayName = displayName
        self.types = types
        self.rarity = rarity
        self.totalStats = totalStats
    }
}

public struct QwishPokedexResponse: Codable, Equatable {
    public let summary: QwishPokedexViewSummary
    public let entries: [QwishPokedexEntry]
}

public struct QwishPokedexViewSummary: Codable, Equatable {
    public let seenCount: Int
    public let caughtCount: Int
    public let total: Int
}

public struct QwishPokedexEntry: Codable, Equatable, Identifiable {
    public var id: Int { pokemon.id }

    public let pokemon: QwishPokemonSummary
    public let tier: String?
    public let tierLabel: String?
    public let seen: Bool
    public let caught: Bool
    public let seenCount: Int
    public let caughtCount: Int
    public let firstSeenAt: String?
    public let lastSeenAt: String?
    public let firstCaughtAt: String?
    public let lastCaughtAt: String?
    public let regions: [String]?
}

public struct QwishWildStateResponse: Codable, Equatable {
    public let progress: QwishWildProgress?
    public let regions: [QwishWildRegion]
    public let defaultRegionId: String?

    public init(
        progress: QwishWildProgress?,
        regions: [QwishWildRegion],
        defaultRegionId: String?
    ) {
        self.progress = progress
        self.regions = regions
        self.defaultRegionId = defaultRegionId
    }
}

public struct QwishWildProgress: Codable, Equatable {
    public let currentRegionId: String?
    public let currentNodeId: String?
}

public struct QwishWildRegion: Codable, Equatable, Identifiable {
    public var id: String { regionId }

    public let regionId: String
    public let name: String?
    public let displayName: String?
    public let nodes: [QwishWildNode]?
}

public struct QwishWildNode: Codable, Equatable, Identifiable {
    public var id: String { nodeId }

    public let nodeId: String
    public let name: String?
    public let displayName: String?
    public let unlockedByDefault: Bool?
}

public struct QwishWildCreatureSummary: Codable, Equatable, Identifiable {
    public let id: Int
    public let name: String?
    public let displayName: String?
    public let types: [String]?
    public let rarity: String?
    public let fusionOnly: Bool?
    public let specialKind: String?
}

public struct QwishWildRegionSummary: Codable, Equatable {
    public let id: String?
    public let regionId: String?
    public let name: String?
    public let displayName: String?
}

public struct QwishWildEncounterResponse: Codable, Equatable {
    public let mode: String?
    public let encounterId: String
    public let creature: QwishWildCreatureSummary?
    public let pokemon: QwishWildCreatureSummary?
    public let level: Int
    public let tier: String?
    public let tierLabel: String?
    public let reason: String?
    public let region: QwishWildRegionSummary?
    public let catchRates: [String: Double]?
    public let requiresBattle: Bool?
    public let isBaseForm: Bool?
    public let progress: QwishWildProgress?
}

public struct QwishWildCatchRequest: Encodable, Equatable {
    public let encounterId: String
    public let ball: String

    public init(encounterId: String, ball: String) {
        self.encounterId = encounterId
        self.ball = ball
    }
}

public struct QwishWildCatchResponse: Codable, Equatable {
    public let mode: String?
    public let success: Bool
    public let chance: Double?
    public let ball: String?
    public let creatureId: Int?
    public let level: Int?
    public let creature: QwishWildCreatureSummary?
    public let pokemon: QwishWildCreatureSummary?
    public let pet: QwishOwnedPet?
    public let user: QwishUser
    public let progress: QwishWildProgress?
}

public struct QwishWildChallengeRequest: Encodable, Equatable {
    public let encounterId: String
    public let petInstanceId: String

    public init(encounterId: String, petInstanceId: String) {
        self.encounterId = encounterId
        self.petInstanceId = petInstanceId
    }
}

public struct QwishWildBattleMove: Codable, Equatable {
    public let label: String?
}

public struct QwishWildBattleTurn: Codable, Equatable, Identifiable {
    public var id: Int { turn ?? 0 }

    public let turn: Int?
    public let actor: String?
    public let target: String?
    public let actorName: String?
    public let damage: Int?
    public let effectiveness: Double?
    public let targetHp: Int?
    public let targetMaxHp: Int?
    public let move: QwishWildBattleMove?
}

public struct QwishWildBattleSummary: Codable, Equatable {
    public let ok: Bool?
    public let won: Bool?
    public let canCatch: Bool?
    public let targetFainted: Bool?
    public let expGained: Int?
    public let playerHp: Int?
    public let playerMaxHp: Int?
    public let wildHpRatio: Double?
    public let turns: [QwishWildBattleTurn]?
}

public struct QwishWildBattlePenalty: Codable, Equatable {
    public let applied: Bool?
    public let friendshipDelta: Int?
    public let expDelta: Int?
    public let fatigueDelta: Int?
    public let healingUntil: String?
    public let weaknessHint: QwishWildBattleWeaknessHint?
}

public struct QwishWildBattleWeaknessHint: Codable, Equatable {
    public let defenderType: String?
    public let weakAgainst: [String]?
}

public struct QwishBattleQuotaStatus: Codable, Equatable {
    public let date: String?
    public let used: Int?
    public let failCount: Int?
    public let max: Int?
    public let remaining: Int?
}

public struct QwishWildChallengeResponse: Codable, Equatable {
    public let mode: String?
    public let fled: Bool?
    public let message: String?
    public let battle: QwishWildBattleSummary?
    public let canCatch: Bool?
    public let catchRates: [String: Double]?
    public let user: QwishUser
    public let pet: QwishOwnedPet?
    public let penalty: QwishWildBattlePenalty?
    public let retryStatus: QwishBattleQuotaStatus?
    public let evolvedChallenge: QwishBattleQuotaStatus?
    public let creature: QwishWildCreatureSummary?
    public let pokemon: QwishWildCreatureSummary?
}

public struct QwishWildRetryResponse: Codable, Equatable {
    public let retry: QwishBattleQuotaStatus
    public let evolvedChallenge: QwishBattleQuotaStatus?
    public let user: QwishUser
}

public struct QwishLearningPathResponse: Codable, Equatable {
    public let path: QwishLearningPath
}

public struct QwishLearningPath: Codable, Equatable {
    public let grade: Int?
    public let nodes: [QwishLearningPathNode]
    public let nextNode: QwishLearningPathNode?
}

public struct QwishLearningPathNode: Codable, Equatable, Identifiable {
    public let id: String
    public let title: String?
    public let subject: String?
    public let chapter: String?
    public let order: Int?
    public let status: String?
    public let challengeCount: Int?
    public let passCorrect: Int?
}

public struct QwishStartPathChallengeRequest: Encodable, Equatable {
    public let instanceId: String?

    public init(instanceId: String?) {
        self.instanceId = instanceId
    }
}

public struct QwishLearningQuestion: Codable, Equatable, Identifiable {
    public var id: String { questionId ?? prompt }

    public let questionId: String?
    public let idValue: String?
    public let type: String?
    public let prompt: String
    public let question: String?
    public let choices: [String]?
    public let items: [String]?
    public let subject: String?
    public let difficulty: Int?
    public let knowledgePoint: String?

    private enum CodingKeys: String, CodingKey {
        case questionId
        case idValue = "id"
        case type
        case prompt
        case question
        case choices
        case items
        case subject
        case difficulty
        case knowledgePoint
    }
}

public struct QwishPathChallengeProgress: Codable, Equatable {
    public let index: Int
    public let count: Int
    public let correct: Int
    public let total: Int
}

public struct QwishPathChallengeStartResponse: Codable, Equatable {
    public let sessionId: String
    public let attemptId: String?
    public let mode: String?
    public let node: QwishLearningPathNode
    public let passCorrect: Int
    public let pet: QwishOwnedPet?
    public let question: QwishLearningQuestion
    public let progress: QwishPathChallengeProgress
    public let answerUrl: String?

    public init(
        sessionId: String,
        attemptId: String?,
        mode: String?,
        node: QwishLearningPathNode,
        passCorrect: Int,
        pet: QwishOwnedPet?,
        question: QwishLearningQuestion,
        progress: QwishPathChallengeProgress,
        answerUrl: String?
    ) {
        self.sessionId = sessionId
        self.attemptId = attemptId
        self.mode = mode
        self.node = node
        self.passCorrect = passCorrect
        self.pet = pet
        self.question = question
        self.progress = progress
        self.answerUrl = answerUrl
    }
}

public struct QwishAnswerPathChallengeRequest: Encodable, Equatable {
    public let answer: String

    public init(answer: String) {
        self.answer = answer
    }
}

public struct QwishLearningReward: Codable, Equatable {
    public let exp: Int?
    public let coins: Int?
    public let item: String?
    public let itemQty: Int?
    public let leveledUp: Bool?
}

public struct QwishPathChallengeCompletion: Codable, Equatable {
    public let ok: Bool?
    public let alreadyCompleted: Bool?
    public let rewards: QwishLearningReward?
}

public struct QwishPathChallengeResult: Codable, Equatable {
    public let attemptId: String?
    public let status: String?
    public let score: Int?
    public let total: Int?
    public let accuracy: Double?
    public let passCorrect: Int?
    public let passed: Bool?
    public let completion: QwishPathChallengeCompletion?
}

public struct QwishPathChallengeAnswerResponse: Codable, Equatable {
    public let correct: Bool
    public let correctAnswer: String?
    public let reward: QwishLearningReward?
    public let user: QwishUser
    public let pet: QwishOwnedPet?
    public let done: Bool
    public let nextQuestion: QwishLearningQuestion?
    public let progress: QwishPathChallengeProgress
    public let challenge: QwishPathChallengeResult?
    public let path: QwishLearningPath?
}

public struct QwishKnowledgeLadderStatusResponse: Codable, Equatable {
    public let isOpen: Bool
    public let nextOpenAt: String?
    public let currentSession: QwishKnowledgeLadderSession?
    public let tier: String?
    public let dailyLimit: Int?
    public let dailyUsed: Int?
    public let grade: Int?
    public let stage: String?
    public let coasts: [QwishKnowledgeLadderCoast]
    public let currentProgress: Int?
    public let totalQuestions: Int?
    public let bySubject: [String: QwishKnowledgeLadderSubjectProgress]?
    public let history: [QwishKnowledgeLadderHistoryItem]
    public let userProgress: QwishKnowledgeLadderUserProgress?
}

public struct QwishKnowledgeLadderSession: Codable, Equatable {
    public let dateKey: String?
}

public struct QwishKnowledgeLadderCoast: Codable, Equatable, Identifiable {
    public var id: String { key }

    public let key: String
    public let label: String?
}

public struct QwishKnowledgeLadderSubjectProgress: Codable, Equatable {
    public let progress: Int?
    public let total: Int?
    public let todayAnswered: Int?
    public let dropCounter: Int?
    public let correctCount: Int?
}

public struct QwishKnowledgeLadderHistoryItem: Codable, Equatable, Identifiable {
    public var id: String { "\(at ?? date ?? subject ?? "history")-\(questionId ?? "")" }

    public let at: String?
    public let date: String?
    public let subject: String?
    public let questionId: String?
    public let correct: Bool?
    public let exp: Int?
    public let total: Int?
}

public struct QwishKnowledgeLadderUserProgress: Codable, Equatable {
    public let totalAnswered: Int?
    public let correctAnswered: Int?
    public let todayAnswered: Int?
    public let dailyLimit: Int?
    public let tier: String?
    public let nextRewardAt: Int?
}

public struct QwishKnowledgeLadderNextRequest: Encodable, Equatable {
    public let subject: String

    public init(subject: String) {
        self.subject = subject
    }
}

public struct QwishKnowledgeLadderQuestionResponse: Codable, Equatable, Identifiable {
    public let id: String
    public let fingerprint: String?
    public let answerToken: String?
    public let question: String?
    public let prompt: String?
    public let choices: [String]
    public let subject: String?
    public let knowledgePoint: String?
    public let difficulty: Int?
    public let grade: Int?
    public let source: String?

    public var displayPrompt: String {
        prompt ?? question ?? ""
    }
}

public struct QwishKnowledgeLadderAnswerRequest: Encodable, Equatable {
    public let questionId: String
    public let choice: String
    public let fingerprint: String?
    public let answerToken: String?

    public init(questionId: String, choice: String, fingerprint: String?, answerToken: String?) {
        self.questionId = questionId
        self.choice = choice
        self.fingerprint = fingerprint
        self.answerToken = answerToken
    }
}

public struct QwishKnowledgeLadderAnswerResponse: Codable, Equatable {
    public let correct: Bool
    public let explanation: String?
    public let correctAnswer: String?
    public let expGained: Int?
    public let expAppliedToPetId: String?
    public let subject: String?
    public let totalAnswered: Int?
    public let correctAnswered: Int?
    public let coinReward: Int?
    public let coins: Int?
    public let subjectProgress: Int?
    public let subjectTotal: Int?
    public let subjectDropCounter: Int?
    public let nextRewardAt: Int?
    public let equipmentReward: QwishKnowledgeLadderEquipmentReward?
    public let rewards: QwishKnowledgeLadderRewards?
}

public struct QwishKnowledgeLadderEquipmentReward: Codable, Equatable, Identifiable {
    public let id: String
    public let name: String?
    public let slot: String?
    public let rarity: String?
    public let baseStats: [String: Int]?
}

public struct QwishKnowledgeLadderRewards: Codable, Equatable {
    public let exp: Int?
    public let equipment: QwishKnowledgeLadderEquipmentReward?
}

public struct QwishWrongBookResponse: Codable, Equatable {
    public let wrongBook: [QwishWrongBookItem]
}

public struct QwishWrongBookItem: Codable, Equatable, Identifiable {
    public var id: String { itemId ?? "\(subject ?? "unknown")-\(at ?? question)" }

    public let itemId: String?
    public let at: String?
    public let question: String
    public let answer: String?
    public let given: String?
    public let subject: String?
    public let difficulty: Int?
    public let knowledgePoint: String?
    public let type: String?

    private enum CodingKeys: String, CodingKey {
        case itemId = "id"
        case at
        case question
        case answer
        case given
        case subject
        case difficulty
        case knowledgePoint
        case type
    }
}

public struct QwishWrongBookRetryRequest: Encodable, Equatable {
    public let id: String?
    public let index: Int?
    public let instanceId: String?

    public init(id: String?, index: Int?, instanceId: String?) {
        self.id = id
        self.index = index
        self.instanceId = instanceId
    }
}

public struct QwishWrongBookRetryResponse: Codable, Equatable {
    public let sessionId: String
    public let mode: String?
    public let pet: QwishOwnedPet?
    public let question: QwishLearningQuestion
    public let progress: QwishPathChallengeProgress
    public let reviewOf: QwishWrongBookItem

    public init(
        sessionId: String,
        mode: String?,
        pet: QwishOwnedPet?,
        question: QwishLearningQuestion,
        progress: QwishPathChallengeProgress,
        reviewOf: QwishWrongBookItem
    ) {
        self.sessionId = sessionId
        self.mode = mode
        self.pet = pet
        self.question = question
        self.progress = progress
        self.reviewOf = reviewOf
    }
}

public struct QwishLessonAnswerRequest: Encodable, Equatable {
    public let answer: String

    public init(answer: String) {
        self.answer = answer
    }
}

public struct QwishLessonAnswerResponse: Codable, Equatable {
    public let correct: Bool
    public let correctAnswer: String?
    public let reward: QwishLearningReward?
    public let completionReward: QwishDungeonCompletionReward?
    public let user: QwishUser
    public let pet: QwishOwnedPet?
    public let done: Bool
    public let nextQuestion: QwishLearningQuestion?
    public let progress: QwishPathChallengeProgress
}

public struct QwishDungeonCompletionReward: Codable, Equatable {
    public let item: String?
    public let reason: String?
    public let bonus: String?
}

public struct QwishDungeonsResponse: Codable, Equatable {
    public let dungeons: [QwishDungeon]
    public let grade: Int?
}

public struct QwishDungeon: Codable, Equatable, Identifiable {
    public let id: String
    public let name: String?
    public let subject: String?
    public let displaySubject: String?
    public let subjectLabel: String?
    public let difficulty: Int?
    public let count: Int?
    public let rewardItem: String?
    public let description: String?
}

public struct QwishDungeonStartRequest: Encodable, Equatable {
    public let dungeonId: String
    public let instanceId: String?

    public init(dungeonId: String, instanceId: String?) {
        self.dungeonId = dungeonId
        self.instanceId = instanceId
    }
}

public struct QwishDungeonStartResponse: Codable, Equatable {
    public let sessionId: String
    public let mode: String?
    public let dungeon: QwishDungeon
    public let pet: QwishOwnedPet?
    public let question: QwishLearningQuestion
    public let progress: QwishPathChallengeProgress

    public init(
        sessionId: String,
        mode: String?,
        dungeon: QwishDungeon,
        pet: QwishOwnedPet?,
        question: QwishLearningQuestion,
        progress: QwishPathChallengeProgress
    ) {
        self.sessionId = sessionId
        self.mode = mode
        self.dungeon = dungeon
        self.pet = pet
        self.question = question
        self.progress = progress
    }
}

public struct QwishCoopDungeonSessionsResponse: Codable, Equatable {
    public let sessions: [QwishCoopDungeonSession]

    public init(sessions: [QwishCoopDungeonSession]) {
        self.sessions = sessions
    }
}

public struct QwishCoopDungeonSessionResponse: Codable, Equatable {
    public let session: QwishCoopDungeonSession

    public init(session: QwishCoopDungeonSession) {
        self.session = session
    }
}

public struct QwishCoopDungeonInviteRequest: Encodable, Equatable {
    public let friendUserId: Int
    public let dungeonId: String
    public let expiresInMinutes: Int?

    public init(friendUserId: Int, dungeonId: String, expiresInMinutes: Int? = nil) {
        self.friendUserId = friendUserId
        self.dungeonId = dungeonId
        self.expiresInMinutes = expiresInMinutes
    }
}

public struct QwishCoopDungeonResultRequest: Encodable, Equatable {
    public let correct: Int
    public let total: Int
    public let petInstanceId: String?

    public init(correct: Int, total: Int, petInstanceId: String?) {
        self.correct = correct
        self.total = total
        self.petInstanceId = petInstanceId
    }
}

public struct QwishCoopDungeonPermissions: Codable, Equatable {
    public let canJoin: Bool?
    public let canStart: Bool?
    public let canCancel: Bool?
    public let canSubmitResult: Bool?
}

public struct QwishCoopDungeonSubmission: Codable, Equatable, Identifiable {
    public var id: String { "\(user.id)-\(submittedAt ?? "pending")" }

    public let user: QwishPublicUserLite
    public let correct: Int
    public let total: Int
    public let accuracy: Double?
    public let petInstanceId: String?
    public let submittedAt: String?
}

public struct QwishCoopDungeonReward: Codable, Equatable, Identifiable {
    public var id: String { "\(userId)-\(petInstanceId ?? "pet")-\(awardedAt ?? "reward")" }

    public let userId: Int
    public let petInstanceId: String?
    public let exp: Int?
    public let friendship: Int?
    public let awardedAt: String?
}

public struct QwishCoopDungeonResultSummary: Codable, Equatable {
    public let totalCorrect: Int?
    public let totalQuestions: Int?
    public let accuracy: Double?
}

public struct QwishCoopDungeonResult: Codable, Equatable {
    public let completedByUserId: Int?
    public let submissions: [QwishCoopDungeonSubmission]
    public let rewards: [QwishCoopDungeonReward]?
    public let summary: QwishCoopDungeonResultSummary?
}

public struct QwishCoopDungeonSession: Codable, Equatable, Identifiable {
    public let id: String
    public let status: String
    public let dungeon: QwishDungeon
    public let host: QwishPublicUserLite
    public let partner: QwishPublicUserLite
    public let createdAt: String?
    public let updatedAt: String?
    public let expiresAt: String?
    public let joinedAt: String?
    public let startedAt: String?
    public let cancelledAt: String?
    public let completedAt: String?
    public let result: QwishCoopDungeonResult?
    public let permissions: QwishCoopDungeonPermissions?
}

public struct QwishCoopDungeonResultResponse: Codable, Equatable {
    public let session: QwishCoopDungeonSession
    public let reward: QwishCoopDungeonReward?
}

public struct QwishDailyStatusResponse: Codable, Equatable {
    public let daily: QwishDailyStatus
}

public struct QwishDailyStatus: Codable, Equatable {
    public let date: String?
    public let answered: Int
    public let correct: Int
    public let claimed: Bool
    public let goals: QwishDailyGoals
    public let complete: Bool
}

public struct QwishDailyGoals: Codable, Equatable {
    public let answered: Int
    public let correct: Int
}

public struct QwishLessonStartRequest: Encodable, Equatable {
    public let subject: String
    public let difficulty: Int
    public let count: Int
    public let instanceId: String?

    public init(subject: String, difficulty: Int, count: Int, instanceId: String?) {
        self.subject = subject
        self.difficulty = difficulty
        self.count = count
        self.instanceId = instanceId
    }
}

public struct QwishLessonStartResponse: Codable, Equatable {
    public let sessionId: String
    public let pet: QwishOwnedPet?
    public let question: QwishLearningQuestion
    public let progress: QwishPathChallengeProgress

    public init(
        sessionId: String,
        pet: QwishOwnedPet?,
        question: QwishLearningQuestion,
        progress: QwishPathChallengeProgress
    ) {
        self.sessionId = sessionId
        self.pet = pet
        self.question = question
        self.progress = progress
    }
}

public struct QwishDailyRewardItems: Codable, Equatable {
    public let items: [QwishDailyRewardItem]
}

public struct QwishDailyRewardItem: Codable, Equatable, Identifiable {
    public var id: String { name }

    public let name: String
    public let qty: Int
}

public struct QwishDailyClaimResponse: Codable, Equatable {
    public let user: QwishUser
    public let claim: QwishDailyClaimResult
}

public struct QwishDailyClaimResult: Codable, Equatable {
    public let ok: Bool
    public let rewards: QwishDailyRewardItems
}

public struct QwishGachaInfoResponse: Codable, Equatable {
    public let coins: Int
    public let singleCost: Int
    public let tenCost: Int
    public let pool: Int
    public let rarityWeight: [String: Double]?

    public init(
        coins: Int,
        singleCost: Int,
        tenCost: Int,
        pool: Int,
        rarityWeight: [String: Double]? = nil
    ) {
        self.coins = coins
        self.singleCost = singleCost
        self.tenCost = tenCost
        self.pool = pool
        self.rarityWeight = rarityWeight
    }
}

public struct QwishGachaPullRequest: Encodable, Equatable {
    public let count: Int

    public init(count: Int) {
        self.count = count == 10 ? 10 : 1
    }
}

public struct QwishGachaPullPokemon: Codable, Equatable, Identifiable {
    public let id: Int
    public let displayName: String?
    public let types: [String]?
    public let rarity: String?
}

public struct QwishGachaPullResult: Codable, Equatable, Identifiable {
    public var id: String { "\(pokemon.id)-\(rarity)" }

    public let pokemon: QwishGachaPullPokemon
    public let rarity: String
}

public struct QwishGachaPullResponse: Codable, Equatable {
    public let ok: Bool
    public let coins: Int
    public let results: [QwishGachaPullResult]
    public let user: QwishUser
}

public struct QwishSetActivePetRequest: Encodable, Equatable {
    public let instanceId: String

    public init(instanceId: String) {
        self.instanceId = instanceId
    }
}

public struct QwishSetActivePetResponse: Codable, Equatable {
    public let user: QwishUser
    public let pet: QwishOwnedPet
}

public struct QwishStarShopProductsResponse: Codable, Equatable {
    public let version: String?
    public let sets: [QwishStarShopSet]
}

public struct QwishStarShopSet: Codable, Equatable, Identifiable {
    public var id: String { setId }

    public let setId: String
    public let name: String?
    public let displayName: String?
    public let rarity: String?
    public let priceCNY: Double?
    public let items: [QwishStarShopItem]?
}

public struct QwishStarShopItem: Codable, Equatable, Identifiable {
    public var id: String { itemId ?? name ?? displayName ?? "unknown-item" }

    public let itemId: String?
    public let name: String?
    public let displayName: String?
    public let qty: Int?
}

public struct QwishUserFeedback: Codable, Equatable, Identifiable {
    public let id: Int
    public let content: String
    public let status: String?
    public let adminReply: String?
    public let createdAt: String?
    public let repliedAt: String?
}

public struct QwishUserFeedbackListResponse: Codable, Equatable {
    public let feedbacks: [QwishUserFeedback]
    public let todayRemaining: Int
    public let dailyLimit: Int?
}

public struct QwishUserFeedbackRequest: Encodable, Equatable {
    public let content: String

    public init(content: String) {
        self.content = content
    }
}

public struct QwishUserFeedbackCreateResponse: Codable, Equatable {
    public let ok: Bool
    public let feedback: QwishUserFeedback
    public let todayRemaining: Int
}

public struct QwishClientErrorReportRequest: Encodable, Equatable {
    public var message: String
    public var stack: String?
    public var url: String?
    public var userAgent: String?
    public var source: String
    public var ts: String

    public init(
        message: String,
        stack: String? = nil,
        url: String? = nil,
        userAgent: String? = nil,
        source: String = "ios-native",
        ts: String = ISO8601DateFormatter().string(from: Date())
    ) {
        self.message = message
        self.stack = stack
        self.url = url
        self.userAgent = userAgent
        self.source = source
        self.ts = ts
    }
}

public struct QwishClientErrorReportResponse: Codable, Equatable {
    public let ok: Bool?
}

public struct QwishPublicUserLite: Codable, Equatable, Identifiable {
    public let id: Int
    public let username: String?
    public let schoolId: Int?
    public let disabled: Bool?
    public let pokemonCount: Int?
}

public struct QwishFriendship: Codable, Equatable, Identifiable {
    public let id: Int
    public let status: String
    public let direction: String?
    public let user: QwishPublicUserLite
    public let createdAt: String?
    public let updatedAt: String?
}

public struct QwishFriendsResponse: Codable, Equatable {
    public let friends: [QwishFriendship]
    public let pending: [QwishFriendship]?
}

public struct QwishUserSearchResponse: Codable, Equatable {
    public let users: [QwishPublicUserLite]
    public let cooldownMs: Int?
}

public struct QwishFriendRequestRequest: Encodable, Equatable {
    public let targetUserId: Int

    public init(targetUserId: Int) {
        self.targetUserId = targetUserId
    }
}

public struct QwishFriendRequestResponse: Codable, Equatable {
    public let request: QwishFriendship
}

public struct QwishFriendActionResponse: Codable, Equatable {
    public let friend: QwishFriendship?
    public let request: QwishFriendship?
    public let ok: Bool?
}

public struct QwishFriendPet: Codable, Equatable, Identifiable {
    public var id: String { instanceId ?? String(pokemonId) }

    public let instanceId: String?
    public let pokemonId: Int
    public let nickname: String?
    public let displayName: String?
    public let level: Int?
    public let friendship: Int?
    public let active: Bool?
    public let obtainedAt: String?
    public let source: String?
    public let types: [String]?
    public let sprites: [String: String]?
    public let canInteract: Bool?
    public let canPlayCry: Bool?
    public let cry: String?
}

public struct QwishFriendPokemonResponse: Codable, Equatable {
    public let user: QwishPublicUserLite
    public let pokemon: [QwishFriendPet]
    public let readonly: Bool?
}

public struct QwishPrivateMessage: Codable, Equatable, Identifiable {
    public let id: Int
    public let fromUserId: Int
    public let toUserId: Int
    public let fromUsername: String?
    public let toUsername: String?
    public let content: String
    public let createdAt: String?
}

public struct QwishPrivateMessagesResponse: Codable, Equatable {
    public let messages: [QwishPrivateMessage]
}

public struct QwishPrivateMessageRequest: Encodable, Equatable {
    public let toUserId: Int
    public let content: String

    public init(toUserId: Int, content: String) {
        self.toUserId = toUserId
        self.content = content
    }
}

public struct QwishPrivateMessageSendResponse: Codable, Equatable {
    public let message: QwishPrivateMessage
}

public struct QwishAPIToken: Codable, Equatable {
    public let token: String
    public let tokenType: String
    public let expiresAt: String
    public let id: String
}

public struct QwishAuthResponse: Codable, Equatable {
    public let user: QwishUser
    public let csrfToken: String?
    public let apiToken: QwishAPIToken?
    public let inviteAccepted: Bool?
    public let inviteCode: String?
}

public struct QwishMeResponse: Codable, Equatable {
    public let user: QwishUser?
    public let csrfToken: String?
}

public struct QwishLogoutResponse: Codable, Equatable {
    public let ok: Bool
    public let revokedApiToken: Bool?
}

public struct QwishDeleteAccountRequest: Encodable, Equatable {
    public var reason: String?

    public init(reason: String? = nil) {
        self.reason = reason
    }
}

public struct QwishDeleteAccountResponse: Codable, Equatable {
    public let ok: Bool
    public let status: String?
    public let retentionDays: Int?
    public let deleteRequestedAt: String?
    public let deleteScheduledPurgeAt: String?
    public let message: String?
    public let hadRequest: Bool?
}

public struct QwishDeleteAccountStatusResponse: Codable, Equatable {
    public let ok: Bool
    public let status: String?
    public let retentionDays: Int?
    public let deleteRequestedAt: String?
    public let deleteScheduledPurgeAt: String?
    public let deleteReason: String?
}

public struct QwishRegisterRequest: Encodable, Equatable {
    public var phone: String
    public var username: String?
    public var password: String
    public var passwordConfirm: String
    public var age: Int?
    public var grade: Int?
    public var goal: String?
    public var schoolId: Int?
    public var role: String?
    public var agentInviteCode: String?
    public var client: String
    public var issueApiToken: Bool

    public init(
        phone: String,
        username: String? = nil,
        password: String,
        passwordConfirm: String? = nil,
        age: Int? = nil,
        grade: Int? = nil,
        goal: String? = nil,
        schoolId: Int? = nil,
        role: String? = nil,
        agentInviteCode: String? = nil,
        client: String = "ios",
        issueApiToken: Bool = true
    ) {
        self.phone = phone
        self.username = username
        self.password = password
        self.passwordConfirm = passwordConfirm ?? password
        self.age = age
        self.grade = grade
        self.goal = goal
        self.schoolId = schoolId
        self.role = role
        self.agentInviteCode = agentInviteCode
        self.client = client
        self.issueApiToken = issueApiToken
    }
}

public struct QwishLoginRequest: Encodable, Equatable {
    public var phone: String?
    public var username: String?
    public var password: String
    public var client: String
    public var issueApiToken: Bool

    public init(
        phone: String? = nil,
        username: String? = nil,
        password: String,
        client: String = "ios",
        issueApiToken: Bool = true
    ) {
        self.phone = phone
        self.username = username
        self.password = password
        self.client = client
        self.issueApiToken = issueApiToken
    }
}

struct QwishErrorEnvelope: Decodable {
    let error: String?
    let message: String?
    let code: String?
}
