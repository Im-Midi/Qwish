import SwiftUI
import QwishAppSupport
import QwishUI

@available(iOS 16.0, macOS 13.0, *)
@main
struct QwishApp: App {
    private let launchConfigurationResult: Result<QwishAppLaunchConfiguration, Error> = Result {
        try QwishAppLaunchConfiguration.production()
    }

    var body: some Scene {
        WindowGroup {
            switch launchConfigurationResult {
            case .success(let launchConfiguration):
                QwishRootView(
                    apiConfiguration: launchConfiguration.apiConfiguration,
                    captureTargetID: launchConfiguration.captureTargetID
                )
                    .tint(.indigo)
            case .failure(let error):
                QwishLaunchConfigurationErrorView(errorDescription: String(describing: error))
            }
        }
    }
}

@available(iOS 16.0, macOS 13.0, *)
private struct QwishLaunchConfigurationErrorView: View {
    let errorDescription: String

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.largeTitle)
                .foregroundStyle(.orange)
            Text("Qwish 配置未完成")
                .font(.title2.bold())
            Text("请在 Xcode Release 配置或环境变量中设置 QWISH_API_BASE_URL，并确保它是正式 HTTPS 后端地址。")
                .foregroundStyle(.secondary)
            Text(errorDescription)
                .font(.footnote.monospaced())
                .foregroundStyle(.secondary)
                .textSelection(.enabled)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
    }
}
