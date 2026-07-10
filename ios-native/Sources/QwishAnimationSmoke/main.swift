import CoreGraphics
import Foundation
import QwishAnimation

enum QwishAnimationSmokeError: Error, CustomStringConvertible {
    case failed(String)

    var description: String {
        switch self {
        case .failed(let message): return message
        }
    }
}

@main
struct QwishAnimationSmoke {
    static func main() throws {
        guard let manifest = QwishSpriteSheetAssets.bundledManifest(creatureId: 1) else {
            throw QwishAnimationSmokeError.failed("bundled manifest for creature 1")
        }
        try expect(QwishSpriteSheetAssets.bundledCreatureIds.contains(1), "bundled creature id")
        try expect(QwishSpriteSheetAssets.resourceExists(for: manifest), "bundled sprite sheet resource")
        try expect(manifest.imageName == "creature-sheet-1", "native image name")
        try expect(manifest.resource == "creature-sheet-1.png", "native png resource")
        try expect(manifest.frameWidth == 96 && manifest.frameHeight == 96, "native frame size")
        try expect(manifest.frames == 8 && manifest.columns == 6 && manifest.rows == 2, "native sheet grid")
        try expect(manifest.sheetWidth == 586 && manifest.sheetHeight == 194, "native sheet dimensions")
        try expect(QwishAnimationRenderContract.edgePaddingPixels == 2, "render contract edge padding")
        try expect(QwishAnimationRenderContract.maxSpritePointSize == 112, "render contract max sprite point size")
        try expect(QwishAnimationRenderContract.maxSpriteScale == 1.12, "render contract max sprite scale")
        try expect(QwishAnimationRenderContract.sourceRectPixelSnapping, "render contract source rect pixel snapping")
        try expect(QwishAnimationRenderContract.nearestNeighborInterpolation, "render contract nearest neighbor interpolation")
        try expect(QwishAnimationRenderContract.canvasClearsEveryFrame, "render contract clears canvas every frame")
        try expect(abs(QwishAnimationRenderContract.snapToDevicePixel(10.2, displayScale: 3) - (31.0 / 3.0)) < 0.0001, "device pixel snapping")

        let animator = QwishSpriteSheetAnimator(manifest: manifest)

        try expect(animator.frameIndex(elapsedSeconds: 0) == 0, "initial frame")
        try expect(animator.frameIndex(elapsedSeconds: 1 / manifest.fps) == 1, "fps frame advance")
        try expect(animator.frameIndex(elapsedSeconds: Double(manifest.frames) / manifest.fps) == 0, "loop frame")
        try expect(animator.frameIndex(elapsedSeconds: 2, reducedMotion: true) == 0, "reduced motion")
        try expect(animator.frameSourceRect(index: 0) == CGRect(x: 0, y: 0, width: 96, height: 96), "frame 0 rect")
        try expect(animator.frameSourceRect(index: 1) == CGRect(x: 98, y: 0, width: 96, height: 96), "frame 1 padding rect")
        try expect(animator.frameSourceRect(index: 6) == CGRect(x: 0, y: 98, width: 96, height: 96), "next row padding rect")
        try expect(animator.snappedFrameSourceRect(index: 1, displayScale: 3) == CGRect(x: 98, y: 0, width: 96, height: 96), "snapped source rect keeps sprite cell aligned")
        try testRemoteSpriteSheetCatalog()
        try testNativeAnimationScenes()

        if #available(iOS 16.0, macOS 13.0, *) {
            _ = QwishSpriteSheetView(manifest: manifest)
            _ = QwishSpriteSheetView(manifest: .placeholder(), reducedMotion: true)
            _ = QwishNativeAnimationStageView(scene: .movement, primaryCreatureId: 1)
            _ = QwishNativeAnimationStageView(scene: .capture)
            _ = QwishNativeAnimationStageView(scene: .battle)
            _ = QwishNativeAnimationStageView(scene: .gacha)
        }

        print("QwishAnimationSmoke passed")
    }

    private static func testRemoteSpriteSheetCatalog() throws {
        try expect(QwishSpriteSheetAssets.availableCreatureIds.count == 438, "all creature metadata is available")
        try expect(QwishSpriteSheetAssets.bundledCreatureIds == [1, 12, 25, 101], "only review fallback sheets are bundled")
        guard let remoteManifest = QwishSpriteSheetAssets.manifest(creatureId: 2) else {
            throw QwishAnimationSmokeError.failed("remote manifest for creature 2")
        }
        try expect(remoteManifest.creatureId == 2, "remote manifest keeps requested species")
        try expect(QwishSpriteSheetAssets.bestManifest(creatureId: 2).creatureId == 2, "best manifest does not substitute creature 1")
        let unknownManifest = QwishSpriteSheetAssets.bestManifest(creatureId: 999)
        try expect(unknownManifest.creatureId == 999, "unknown creature keeps requested species id")
        try expect(unknownManifest.resource == nil && unknownManifest.sourceWebp == nil, "unknown creature cannot substitute a bundled species")
        try expect(QwishSpriteSheetAssets.bundledManifest(creatureId: 2) == nil, "remote creature is not falsely marked bundled")
        try expect(!QwishSpriteSheetAssets.resourceExists(for: remoteManifest), "remote creature has no bundled resource")
        let baseURL = URL(string: "https://api.qwish.test/root")!
        try expect(
            QwishSpriteSheetAssets.remoteURL(sourcePath: remoteManifest.sourceWebp, baseURL: baseURL)?.absoluteString
                == "https://api.qwish.test/assets/creatures/sheets/2.webp",
            "remote sprite URL is rooted at the production host"
        )
        try expect(
            QwishSpriteSheetAssets.remoteURL(sourcePath: remoteManifest.sourceFallback, baseURL: baseURL)?.absoluteString
                == "https://api.qwish.test/assets/creatures/2.png",
            "remote static fallback URL"
        )
        try expect(
            QwishSpriteSheetAssets.remoteURL(sourcePath: "public/../secret", baseURL: baseURL) == nil,
            "remote sprite path traversal is rejected"
        )
        try expect(
            QwishSpriteSheetAssets.remoteURL(sourcePath: remoteManifest.sourceWebp, baseURL: URL(string: "http://api.qwish.test")!) == nil,
            "remote sprite URL requires HTTPS"
        )
        try expect(QwishRemoteSpriteSheetLoader.diskCacheBytes == 192 * 1024 * 1024, "remote sprite disk cache limit")
        try expect(QwishRemoteSpriteSheetLoader.maximumAssetBytes == 8 * 1024 * 1024, "remote sprite response limit")
    }

    private static func testNativeAnimationScenes() throws {
        let reviewFiles = Set(QwishNativeAnimationScene.allCases.map(\.reviewFileBasename))
        try expect(reviewFiles == [
            "ios-animation-movement",
            "ios-animation-capture",
            "ios-animation-battle",
            "ios-animation-gacha",
        ], "native animation review file basenames")

        let canvas = CGSize(width: 320, height: 180)
        let movement = QwishAnimationPlayback(scene: .movement)
        let movementStart = movement.primaryState(progress: 0, canvasSize: canvas)
        let movementEnd = movement.primaryState(progress: 1, canvasSize: canvas)
        try expect(movement.progress(elapsedSeconds: 10, reducedMotion: true) == 0.18, "reduced motion scene progress")
        try expect(movementStart.offset.width < movementEnd.offset.width, "movement trajectory moves horizontally")
        try expect(movementStart.scale <= QwishAnimationRenderContract.maxSpriteScale, "movement scale respects render contract")

        let capture = QwishAnimationPlayback(scene: .capture)
        try expect(capture.primaryState(progress: 0.85, canvasSize: canvas).opacity < 1, "capture settles and fades")
        try expect(capture.primaryState(progress: 0, canvasSize: canvas).scale <= QwishAnimationRenderContract.maxSpriteScale, "capture scale respects render contract")

        let battle = QwishAnimationPlayback(scene: .battle)
        try expect(QwishNativeAnimationScene.battle.secondaryCreatureId == 12, "battle secondary creature")
        try expect(battle.secondaryState(progress: 0.48, canvasSize: canvas).effectOpacity > 0, "battle impact effect")
        try expect(battle.primaryState(progress: 0.42, canvasSize: canvas).scale <= QwishAnimationRenderContract.maxSpriteScale, "battle scale respects render contract")

        let gacha = QwishAnimationPlayback(scene: .gacha)
        try expect(gacha.primaryState(progress: 0.1, canvasSize: canvas).opacity < gacha.primaryState(progress: 0.6, canvasSize: canvas).opacity, "gacha reveal opacity")
        try expect(gacha.primaryState(progress: 1, canvasSize: canvas).scale <= QwishAnimationRenderContract.maxSpriteScale, "gacha scale respects render contract")
    }

    private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
        if !condition() { throw QwishAnimationSmokeError.failed(message) }
    }
}
