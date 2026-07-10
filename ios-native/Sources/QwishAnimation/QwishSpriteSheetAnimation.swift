import CoreGraphics
import Foundation
import ImageIO
import SwiftUI

public struct QwishSpriteSheetManifest: Codable, Equatable {
    public let creatureId: Int
    public let imageName: String
    public let resource: String?
    public let sourceWebp: String?
    public let sourceFallback: String?
    public let frameWidth: Int
    public let frameHeight: Int
    public let frames: Int
    public let columns: Int
    public let rows: Int
    public let sheetWidth: Int
    public let sheetHeight: Int
    public let padding: Int
    public let fps: Double

    public init(
        creatureId: Int,
        imageName: String,
        resource: String? = nil,
        sourceWebp: String? = nil,
        sourceFallback: String? = nil,
        frameWidth: Int,
        frameHeight: Int,
        frames: Int,
        columns: Int,
        rows: Int,
        sheetWidth: Int,
        sheetHeight: Int,
        padding: Int = 2,
        fps: Double = 8
    ) {
        self.creatureId = creatureId
        self.imageName = imageName
        self.resource = resource
        self.sourceWebp = sourceWebp
        self.sourceFallback = sourceFallback
        self.frameWidth = frameWidth
        self.frameHeight = frameHeight
        self.frames = frames
        self.columns = columns
        self.rows = rows
        self.sheetWidth = sheetWidth
        self.sheetHeight = sheetHeight
        self.padding = padding
        self.fps = fps
    }

    public static func placeholder(creatureId: Int = 1, imageName: String = "creature-sheet-1") -> Self {
        .init(
            creatureId: creatureId,
            imageName: imageName,
            resource: "\(imageName).png",
            frameWidth: 96,
            frameHeight: 96,
            frames: 4,
            columns: 4,
            rows: 1,
            sheetWidth: 390,
            sheetHeight: 96,
            padding: 2,
            fps: 8
        )
    }

    public static func staticImage(creatureId: Int, width: Int, height: Int) -> Self {
        .init(
            creatureId: creatureId,
            imageName: "remote-creature-\(creatureId)",
            frameWidth: width,
            frameHeight: height,
            frames: 1,
            columns: 1,
            rows: 1,
            sheetWidth: width,
            sheetHeight: height,
            padding: 0,
            fps: 1
        )
    }

    public static func unavailable(creatureId: Int) -> Self {
        .init(
            creatureId: creatureId,
            imageName: "unavailable-creature-\(creatureId)",
            frameWidth: 96,
            frameHeight: 96,
            frames: 1,
            columns: 1,
            rows: 1,
            sheetWidth: 96,
            sheetHeight: 96,
            padding: 0,
            fps: 1
        )
    }
}

public struct QwishSpriteSheetCatalog: Codable, Equatable {
    public let version: Int
    public let source: String
    public let format: String
    public let generatedFrom: String
    public let requiresZeroGif: Bool
    public let includedCreatureIds: [Int]
    public let availableCreatureIds: [Int]?
    public let animations: [String: QwishSpriteSheetManifest]
}

public enum QwishSpriteSheetAssets {
    private static let manifestName = "QwishNativeCreatureSheets"
    private static let manifestExtension = "json"
    private static let resourceSubdirectory = "CreatureSheets"

    private static let loadedCatalog: QwishSpriteSheetCatalog? = {
        guard let url = resourceURL(named: manifestName, extension: manifestExtension) else { return nil }
        do {
            let data = try Data(contentsOf: url)
            return try JSONDecoder().decode(QwishSpriteSheetCatalog.self, from: data)
        } catch {
            return nil
        }
    }()

    public static var catalog: QwishSpriteSheetCatalog? { loadedCatalog }

    public static var bundledCreatureIds: [Int] {
        catalog?.includedCreatureIds ?? []
    }

    public static var availableCreatureIds: [Int] {
        if let available = catalog?.availableCreatureIds, !available.isEmpty {
            return available
        }
        guard let animations = catalog?.animations else { return [] }
        return animations.keys.compactMap(Int.init).sorted()
    }

    public static func manifest(creatureId: Int) -> QwishSpriteSheetManifest? {
        catalog?.animations[String(creatureId)]
    }

    public static func bundledManifest(creatureId: Int) -> QwishSpriteSheetManifest? {
        guard bundledCreatureIds.contains(creatureId) else { return nil }
        return manifest(creatureId: creatureId)
    }

    public static func bestManifest(creatureId: Int) -> QwishSpriteSheetManifest {
        manifest(creatureId: creatureId)
            ?? .unavailable(creatureId: creatureId)
    }

    public static func resourceExists(for manifest: QwishSpriteSheetManifest) -> Bool {
        guard let filename = manifest.resource, !filename.isEmpty else { return false }
        let parsed = splitFilename(filename)
        return resourceURL(named: parsed.name, extension: parsed.extension) != nil
    }

    public static func remoteURL(sourcePath: String?, baseURL: URL) -> URL? {
        guard baseURL.scheme?.lowercased() == "https", baseURL.host != nil else { return nil }
        var path = (sourcePath ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !path.isEmpty, !path.contains(".."), !path.contains("\\") else { return nil }
        if path.hasPrefix("public/") {
            path.removeFirst("public".count)
        }
        if !path.hasPrefix("/") {
            path = "/\(path)"
        }
        guard path.hasPrefix("/assets/creatures/") else { return nil }
        guard var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else { return nil }
        components.path = path
        components.query = nil
        components.fragment = nil
        return components.url
    }

    private static func resourceURL(named name: String, extension ext: String) -> URL? {
        Bundle.module.url(forResource: name, withExtension: ext, subdirectory: resourceSubdirectory)
            ?? Bundle.module.url(forResource: name, withExtension: ext)
    }

    private static func splitFilename(_ filename: String) -> (name: String, extension: String) {
        let url = URL(fileURLWithPath: filename)
        let ext = url.pathExtension.isEmpty ? "png" : url.pathExtension
        let name = url.deletingPathExtension().lastPathComponent
        return (name, ext)
    }
}

public struct QwishRemoteSpriteSheetPayload: @unchecked Sendable {
    public let image: CGImage
    public let manifest: QwishSpriteSheetManifest
}

public enum QwishRemoteSpriteSheetLoader {
    public static let memoryCacheBytes = 16 * 1024 * 1024
    public static let diskCacheBytes = 192 * 1024 * 1024
    public static let maximumAssetBytes = 8 * 1024 * 1024
    public static let maximumImageDimension = 4096

    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.default
        configuration.urlCache = URLCache(
            memoryCapacity: memoryCacheBytes,
            diskCapacity: diskCacheBytes,
            directory: nil
        )
        configuration.requestCachePolicy = .returnCacheDataElseLoad
        configuration.timeoutIntervalForRequest = 20
        configuration.timeoutIntervalForResource = 45
        configuration.waitsForConnectivity = true
        return URLSession(configuration: configuration)
    }()

    public static func load(
        manifest: QwishSpriteSheetManifest,
        baseURL: URL
    ) async -> QwishRemoteSpriteSheetPayload? {
        let candidates: [(String?, Bool)] = [
            (manifest.sourceWebp, true),
            (manifest.sourceFallback, false),
        ]
        for (sourcePath, isSpriteSheet) in candidates {
            guard let url = QwishSpriteSheetAssets.remoteURL(sourcePath: sourcePath, baseURL: baseURL) else {
                continue
            }
            if let payload = await load(url: url, manifest: manifest, isSpriteSheet: isSpriteSheet) {
                return payload
            }
        }
        return nil
    }

    private static func load(
        url: URL,
        manifest: QwishSpriteSheetManifest,
        isSpriteSheet: Bool
    ) async -> QwishRemoteSpriteSheetPayload? {
        do {
            var request = URLRequest(url: url)
            request.cachePolicy = .returnCacheDataElseLoad
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse,
                  let responseURL = http.url,
                  (200...299).contains(http.statusCode),
                  hasSameHTTPSOrigin(responseURL, as: url),
                  responseURL.path.hasPrefix("/assets/creatures/"),
                  http.expectedContentLength <= 0 || http.expectedContentLength <= Int64(maximumAssetBytes),
                  !data.isEmpty,
                  data.count <= maximumAssetBytes,
                  let source = CGImageSourceCreateWithData(data as CFData, nil),
                  let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
                  image.width > 0,
                  image.height > 0,
                  image.width <= maximumImageDimension,
                  image.height <= maximumImageDimension else {
                return nil
            }
            if isSpriteSheet {
                guard image.width == manifest.sheetWidth, image.height == manifest.sheetHeight else { return nil }
                return QwishRemoteSpriteSheetPayload(image: image, manifest: manifest)
            }
            return QwishRemoteSpriteSheetPayload(
                image: image,
                manifest: .staticImage(creatureId: manifest.creatureId, width: image.width, height: image.height)
            )
        } catch {
            return nil
        }
    }

    private static func hasSameHTTPSOrigin(_ candidate: URL, as expected: URL) -> Bool {
        guard candidate.scheme?.lowercased() == "https",
              expected.scheme?.lowercased() == "https",
              candidate.host?.lowercased() == expected.host?.lowercased() else {
            return false
        }
        return (candidate.port ?? 443) == (expected.port ?? 443)
    }
}

public enum QwishAnimationRenderContract {
    public static let minSpritePointSize: CGFloat = 72
    public static let maxSpritePointSize: CGFloat = 112
    public static let minSpriteScale: CGFloat = 0.72
    public static let maxSpriteScale: CGFloat = 1.12
    public static let edgePaddingPixels: Int = 2
    public static let sourceRectPixelSnapping = true
    public static let nearestNeighborInterpolation = true
    public static let canvasClearsEveryFrame = true

    public static func clampedSpriteScale(_ value: CGFloat) -> CGFloat {
        min(max(value, minSpriteScale), maxSpriteScale)
    }

    public static func snapToDevicePixel(_ value: CGFloat, displayScale: CGFloat) -> CGFloat {
        let safeScale = max(displayScale, 1)
        return (value * safeScale).rounded(.toNearestOrAwayFromZero) / safeScale
    }

    public static func snappedRect(_ rect: CGRect, displayScale: CGFloat) -> CGRect {
        CGRect(
            x: snapToDevicePixel(rect.minX, displayScale: displayScale),
            y: snapToDevicePixel(rect.minY, displayScale: displayScale),
            width: snapToDevicePixel(rect.width, displayScale: displayScale),
            height: snapToDevicePixel(rect.height, displayScale: displayScale)
        )
    }
}

public struct QwishSpriteSheetAnimator: Equatable {
    public let manifest: QwishSpriteSheetManifest

    public init(manifest: QwishSpriteSheetManifest) {
        self.manifest = manifest
    }

    public func frameIndex(elapsedSeconds: TimeInterval, reducedMotion: Bool = false) -> Int {
        guard !reducedMotion, manifest.frames > 0, manifest.fps > 0 else { return 0 }
        return Int((elapsedSeconds * manifest.fps).rounded(.down)) % manifest.frames
    }

    public func frameSourceRect(index: Int) -> CGRect {
        let safeIndex = max(0, min(index, max(0, manifest.frames - 1)))
        let column = safeIndex % max(1, manifest.columns)
        let row = safeIndex / max(1, manifest.columns)
        let strideX = manifest.frameWidth + manifest.padding
        let strideY = manifest.frameHeight + manifest.padding
        return CGRect(
            x: column * strideX,
            y: row * strideY,
            width: manifest.frameWidth,
            height: manifest.frameHeight
        )
    }

    public func snappedFrameSourceRect(index: Int, displayScale: CGFloat) -> CGRect {
        QwishAnimationRenderContract.snappedRect(
            frameSourceRect(index: index),
            displayScale: displayScale
        )
    }
}

public enum QwishNativeAnimationScene: String, CaseIterable, Identifiable, Equatable {
    case movement
    case capture
    case battle
    case gacha

    public var id: String { rawValue }

    public var reviewFileBasename: String {
        "ios-animation-\(rawValue)"
    }

    public var title: String {
        switch self {
        case .movement: return "Movement / idle"
        case .capture: return "Capture effect"
        case .battle: return "PK battle effect"
        case .gacha: return "Gacha reveal effect"
        }
    }

    public var duration: TimeInterval {
        switch self {
        case .movement: return 2.4
        case .capture: return 1.8
        case .battle: return 2.2
        case .gacha: return 2.0
        }
    }

    public var primaryCreatureId: Int {
        switch self {
        case .movement, .capture: return 1
        case .battle: return 25
        case .gacha: return 101
        }
    }

    public var secondaryCreatureId: Int? {
        switch self {
        case .battle: return 12
        case .movement, .capture, .gacha: return nil
        }
    }
}

public struct QwishAnimationFrameState: Equatable {
    public let offset: CGSize
    public let scale: CGFloat
    public let opacity: Double
    public let effectOpacity: Double

    public init(offset: CGSize, scale: CGFloat, opacity: Double, effectOpacity: Double) {
        self.offset = offset
        self.scale = scale
        self.opacity = opacity
        self.effectOpacity = effectOpacity
    }
}

public struct QwishAnimationPlayback: Equatable {
    public let scene: QwishNativeAnimationScene

    public init(scene: QwishNativeAnimationScene) {
        self.scene = scene
    }

    public static func normalizedProgress(elapsedSeconds: TimeInterval, duration: TimeInterval) -> Double {
        guard duration > 0 else { return 0 }
        let loop = elapsedSeconds.truncatingRemainder(dividingBy: duration)
        return max(0, min(1, loop / duration))
    }

    public static func eased(_ progress: Double) -> Double {
        let t = max(0, min(1, progress))
        return t * t * (3 - 2 * t)
    }

    public static func pulse(_ progress: Double) -> Double {
        let t = max(0, min(1, progress))
        return (sin(t * .pi * 2 - .pi / 2) + 1) / 2
    }

    public func progress(elapsedSeconds: TimeInterval, reducedMotion: Bool = false) -> Double {
        guard !reducedMotion else { return 0.18 }
        return Self.normalizedProgress(elapsedSeconds: elapsedSeconds, duration: scene.duration)
    }

    public func primaryState(progress: Double, canvasSize: CGSize) -> QwishAnimationFrameState {
        let p = max(0, min(1, progress))
        let eased = Self.eased(p)
        let pulse = Self.pulse(p)
        switch scene {
        case .movement:
            return .init(
                offset: CGSize(width: (CGFloat(eased) - 0.5) * canvasSize.width * 0.46, height: CGFloat(pulse - 0.5) * 18),
                scale: QwishAnimationRenderContract.clampedSpriteScale(1),
                opacity: 1,
                effectOpacity: 0.18 + pulse * 0.18
            )
        case .capture:
            let settle = p < 0.62 ? 1 : max(0.2, 1 - (p - 0.62) * 2.2)
            return .init(
                offset: CGSize(width: 0, height: CGFloat(-20 * (1 - settle))),
                scale: QwishAnimationRenderContract.clampedSpriteScale(CGFloat(0.84 + settle * 0.16)),
                opacity: Double(max(0.18, settle)),
                effectOpacity: p < 0.74 ? 0.92 : max(0, 1 - (p - 0.74) * 3.8)
            )
        case .battle:
            let dash = p < 0.42 ? Self.eased(p / 0.42) : max(0, 1 - ((p - 0.42) / 0.58))
            return .init(
                offset: CGSize(width: CGFloat(dash - 0.5) * canvasSize.width * 0.42, height: CGFloat((pulse - 0.5) * 10)),
                scale: QwishAnimationRenderContract.clampedSpriteScale(CGFloat(1 + min(0.12, dash * 0.12))),
                opacity: 1,
                effectOpacity: dash
            )
        case .gacha:
            let reveal = p < 0.35 ? p / 0.35 : 1
            return .init(
                offset: CGSize(width: 0, height: CGFloat((1 - Self.eased(reveal)) * 28 - pulse * 8)),
                scale: QwishAnimationRenderContract.clampedSpriteScale(CGFloat(0.72 + Self.eased(reveal) * 0.28)),
                opacity: Double(Self.eased(reveal)),
                effectOpacity: max(0.24, pulse)
            )
        }
    }

    public func secondaryState(progress: Double, canvasSize: CGSize) -> QwishAnimationFrameState {
        let p = max(0, min(1, progress))
        let hit = p > 0.35 && p < 0.62 ? Self.pulse((p - 0.35) / 0.27) : 0
        return .init(
            offset: CGSize(width: canvasSize.width * 0.22 + CGFloat(hit) * 14, height: CGFloat(hit) * -4),
            scale: QwishAnimationRenderContract.clampedSpriteScale(CGFloat(0.94 + hit * 0.08)),
            opacity: 1,
            effectOpacity: hit
        )
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishSpriteSheetView: View {
    private let manifest: QwishSpriteSheetManifest
    private let reducedMotion: Bool
    private let remoteBaseURL: URL?
    @State private var remotePayload: QwishRemoteSpriteSheetPayload?
    @State private var remoteLoadFailedCreatureId: Int?

    public init(
        manifest: QwishSpriteSheetManifest,
        reducedMotion: Bool = false,
        remoteBaseURL: URL? = nil
    ) {
        self.manifest = manifest
        self.reducedMotion = reducedMotion
        self.remoteBaseURL = remoteBaseURL
    }

    public var body: some View {
        Group {
            if QwishSpriteSheetAssets.resourceExists(for: manifest) {
                QwishSpriteSheetCanvas(
                    manifest: manifest,
                    image: Image(manifest.imageName, bundle: .module),
                    reducedMotion: reducedMotion
                )
            } else if let remotePayload, remotePayload.manifest.creatureId == manifest.creatureId {
                QwishSpriteSheetCanvas(
                    manifest: remotePayload.manifest,
                    image: Image(decorative: remotePayload.image, scale: 1, orientation: .up),
                    reducedMotion: reducedMotion
                )
            } else if remoteLoadFailedCreatureId == manifest.creatureId {
                Image(systemName: "sparkles")
                    .font(.title2)
                    .foregroundStyle(.secondary)
                    .accessibilityLabel("精灵图像暂不可用")
            } else {
                ProgressView()
                    .accessibilityLabel("正在加载精灵图像")
            }
        }
        .aspectRatio(CGFloat(manifest.frameWidth) / CGFloat(manifest.frameHeight), contentMode: .fit)
        .task(id: remoteTaskID) {
            guard !QwishSpriteSheetAssets.resourceExists(for: manifest) else { return }
            guard let remoteBaseURL else {
                remotePayload = nil
                remoteLoadFailedCreatureId = manifest.creatureId
                return
            }
            remotePayload = nil
            remoteLoadFailedCreatureId = nil
            let loaded = await QwishRemoteSpriteSheetLoader.load(manifest: manifest, baseURL: remoteBaseURL)
            guard !Task.isCancelled else { return }
            remotePayload = loaded
            remoteLoadFailedCreatureId = loaded == nil ? manifest.creatureId : nil
        }
        .accessibilityLabel("Qwish creature sprite \(manifest.creatureId)")
    }

    private var remoteTaskID: String {
        "\(remoteBaseURL?.absoluteString ?? "offline")#\(manifest.creatureId)"
    }
}

@available(iOS 16.0, macOS 13.0, *)
private struct QwishSpriteSheetCanvas: View {
    private let animator: QwishSpriteSheetAnimator
    private let image: Image
    private let reducedMotion: Bool
    @Environment(\.displayScale) private var displayScale

    init(manifest: QwishSpriteSheetManifest, image: Image, reducedMotion: Bool) {
        self.animator = QwishSpriteSheetAnimator(manifest: manifest)
        self.image = image
        self.reducedMotion = reducedMotion
    }

    var body: some View {
        TimelineView(.animation) { timeline in
            Canvas(opaque: false, rendersAsynchronously: false) { context, size in
                let elapsed = timeline.date.timeIntervalSinceReferenceDate
                let source = animator.snappedFrameSourceRect(
                    index: animator.frameIndex(elapsedSeconds: elapsed, reducedMotion: reducedMotion),
                    displayScale: displayScale
                )
                let scale = min(size.width / max(source.width, 1), size.height / max(source.height, 1))
                let drawSize = CGSize(
                    width: snap(CGFloat(animator.manifest.sheetWidth) * scale, displayScale: displayScale),
                    height: snap(CGFloat(animator.manifest.sheetHeight) * scale, displayScale: displayScale)
                )
                let origin = CGPoint(
                    x: snap((size.width - source.width * scale) / 2 - source.minX * scale, displayScale: displayScale),
                    y: snap((size.height - source.height * scale) / 2 - source.minY * scale, displayScale: displayScale)
                )
                context.clip(to: Path(CGRect(origin: .zero, size: size)))
                context.draw(
                    image.interpolation(.none),
                    in: CGRect(origin: origin, size: drawSize)
                )
            }
        }
        .aspectRatio(CGFloat(animator.manifest.frameWidth) / CGFloat(animator.manifest.frameHeight), contentMode: .fit)
    }

    private func snap(_ value: CGFloat, displayScale: CGFloat) -> CGFloat {
        QwishAnimationRenderContract.snapToDevicePixel(value, displayScale: displayScale)
    }
}

@available(iOS 16.0, macOS 13.0, *)
public struct QwishNativeAnimationStageView: View {
    private let scene: QwishNativeAnimationScene
    private let primaryCreatureId: Int?
    private let reducedMotion: Bool
    private let remoteAssetBaseURL: URL?
    @Environment(\.accessibilityReduceMotion) private var accessibilityReduceMotion

    public init(
        scene: QwishNativeAnimationScene,
        primaryCreatureId: Int? = nil,
        reducedMotion: Bool = false,
        remoteAssetBaseURL: URL? = nil
    ) {
        self.scene = scene
        self.primaryCreatureId = primaryCreatureId
        self.reducedMotion = reducedMotion
        self.remoteAssetBaseURL = remoteAssetBaseURL
    }

    public var body: some View {
        TimelineView(.animation) { timeline in
            GeometryReader { proxy in
                let playback = QwishAnimationPlayback(scene: scene)
                let shouldReduceMotion = reducedMotion || accessibilityReduceMotion
                let progress = playback.progress(
                    elapsedSeconds: timeline.date.timeIntervalSinceReferenceDate,
                    reducedMotion: shouldReduceMotion
                )
                let primary = playback.primaryState(progress: progress, canvasSize: proxy.size)
                let secondary = playback.secondaryState(progress: progress, canvasSize: proxy.size)
                ZStack {
                    stageBackground
                    stageFloor(progress: progress)
                    sceneEffect(progress: progress, primary: primary, secondary: secondary)
                    if let secondaryCreatureId = scene.secondaryCreatureId {
                        QwishSpriteSheetView(
                            manifest: QwishSpriteSheetAssets.bestManifest(creatureId: secondaryCreatureId),
                            reducedMotion: shouldReduceMotion,
                            remoteBaseURL: remoteAssetBaseURL
                        )
                        .frame(width: spriteSize(proxy.size) * 0.86, height: spriteSize(proxy.size) * 0.86)
                        .scaleEffect(secondary.scale)
                        .offset(secondary.offset)
                        .opacity(secondary.opacity)
                    }
                    QwishSpriteSheetView(
                        manifest: QwishSpriteSheetAssets.bestManifest(creatureId: primaryCreatureId ?? scene.primaryCreatureId),
                        reducedMotion: shouldReduceMotion,
                        remoteBaseURL: remoteAssetBaseURL
                    )
                    .frame(width: spriteSize(proxy.size), height: spriteSize(proxy.size))
                    .scaleEffect(primary.scale)
                    .offset(primary.offset)
                    .opacity(primary.opacity)
                }
                .clipped()
                .accessibilityLabel(scene.title)
            }
        }
        .frame(minHeight: 132)
    }

    private var stageBackground: some View {
        RoundedRectangle(cornerRadius: 8)
            .fill(Color(red: 0.08, green: 0.1, blue: 0.12))
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(Color.white.opacity(0.08), lineWidth: 1)
            )
    }

    private func stageFloor(progress: Double) -> some View {
        VStack {
            Spacer()
            Capsule()
                .fill(Color(red: 0.17, green: 0.45, blue: 0.31).opacity(0.8 + QwishAnimationPlayback.pulse(progress) * 0.12))
                .frame(height: 18)
                .padding(.horizontal, 22)
                .padding(.bottom, 18)
        }
    }

    @ViewBuilder
    private func sceneEffect(
        progress: Double,
        primary: QwishAnimationFrameState,
        secondary: QwishAnimationFrameState
    ) -> some View {
        switch scene {
        case .movement:
            Capsule()
                .fill(Color(red: 0.54, green: 0.8, blue: 1).opacity(primary.effectOpacity))
                .frame(width: 120, height: 8)
                .offset(y: 38)
        case .capture:
            Circle()
                .stroke(Color(red: 0.4, green: 0.78, blue: 1).opacity(primary.effectOpacity), lineWidth: 4)
                .scaleEffect(0.45 + progress)
                .frame(width: 118, height: 118)
            Circle()
                .fill(Color.white.opacity(max(0, primary.effectOpacity - 0.38)))
                .frame(width: 26, height: 26)
                .offset(y: -38)
        case .battle:
            Capsule()
                .fill(Color(red: 1, green: 0.72, blue: 0.28).opacity(primary.effectOpacity))
                .frame(width: 104, height: 12)
                .rotationEffect(.degrees(-10))
                .offset(x: -18, y: -8)
            Circle()
                .stroke(Color(red: 1, green: 0.32, blue: 0.28).opacity(secondary.effectOpacity), lineWidth: 5)
                .frame(width: 64, height: 64)
                .offset(x: 58, y: -8)
        case .gacha:
            Circle()
                .fill(Color(red: 0.92, green: 0.8, blue: 1).opacity(primary.effectOpacity * 0.35))
                .frame(width: 132, height: 132)
            Image(systemName: "sparkles")
                .font(.system(size: 32, weight: .semibold))
                .foregroundStyle(Color(red: 1, green: 0.86, blue: 0.34))
                .offset(x: 52, y: -42)
                .opacity(primary.effectOpacity)
        }
    }

    private func spriteSize(_ size: CGSize) -> CGFloat {
        min(
            max(QwishAnimationRenderContract.minSpritePointSize, size.width * 0.34),
            min(size.height * 0.84, QwishAnimationRenderContract.maxSpritePointSize)
        )
    }
}
