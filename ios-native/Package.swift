// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "QwishNative",
    platforms: [
        .iOS(.v16),
        .macOS(.v13)
    ],
    products: [
        .library(name: "QwishAppSupport", targets: ["QwishAppSupport"]),
        .library(name: "QwishCore", targets: ["QwishCore"]),
        .library(name: "QwishAnimation", targets: ["QwishAnimation"]),
        .library(name: "QwishUI", targets: ["QwishUI"]),
        .executable(name: "QwishApp", targets: ["QwishApp"]),
        .executable(name: "QwishAppSmoke", targets: ["QwishAppSmoke"]),
        .executable(name: "QwishCoreSmoke", targets: ["QwishCoreSmoke"]),
        .executable(name: "QwishAnimationSmoke", targets: ["QwishAnimationSmoke"]),
        .executable(name: "QwishUISmoke", targets: ["QwishUISmoke"])
    ],
    targets: [
        .target(name: "QwishCore"),
        .target(name: "QwishAnimation", resources: [.process("Resources")]),
        .target(name: "QwishUI", dependencies: ["QwishCore", "QwishAnimation"]),
        .target(name: "QwishAppSupport", dependencies: ["QwishCore"]),
        .executableTarget(name: "QwishApp", dependencies: ["QwishAppSupport", "QwishUI"]),
        .executableTarget(name: "QwishAppSmoke", dependencies: ["QwishAppSupport", "QwishUI"]),
        .executableTarget(name: "QwishCoreSmoke", dependencies: ["QwishCore"]),
        .executableTarget(name: "QwishAnimationSmoke", dependencies: ["QwishAnimation"]),
        .executableTarget(name: "QwishUISmoke", dependencies: ["QwishUI"])
    ]
)
