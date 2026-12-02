import AppIntents
import UIKit

/// The app's link scheme; the config plugin writes the build's (loqqa-dev in Loqqa Dev).
private let appScheme = "loqqa"

/// "Log weight": opens today's weight entry from the Action button, Siri, Spotlight or the
/// Shortcuts app. The app opens first, then the link; Expo Router keeps a link that comes in
/// before the JS is running. Translations: plugins/weight-shortcut/strings.json.
struct LogWeightIntent: AppIntent {
  static let title: LocalizedStringResource = "Log weight"
  static let description = IntentDescription("Opens today's weight entry.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    if let url = URL(string: "\(appScheme)://body-weight/today") {
      _ = await UIApplication.shared.open(url)
    }
    return .result()
  }
}

/// "Ask Dot": opens the chat of the user's default dot (the Dots tab) with voice input
/// already recording, so a meal can be said right from the Action button.
struct AskDotIntent: AppIntent {
  static let title: LocalizedStringResource = "Ask Dot"
  static let description = IntentDescription("Opens your default Dot and starts voice input.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    if let url = URL(string: "\(appScheme)://dots/default?voice=1") {
      _ = await UIApplication.shared.open(url)
    }
    return .result()
  }
}

/// Lists both under the app in Shortcuts, Spotlight and the Action button settings, no setup
/// needed. Those list a shortcut only with a short title and a symbol, which need iOS 17, as the
/// Action button does.
@available(iOS 17.0, *)
struct LoqqaShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: LogWeightIntent(),
      phrases: [
        "Log weight in \(.applicationName)",
        "Log my weight in \(.applicationName)",
      ],
      shortTitle: "Log weight",
      systemImageName: "scalemass"
    )
    AppShortcut(
      intent: AskDotIntent(),
      phrases: [
        "Ask Dot in \(.applicationName)",
        "Ask my Dot in \(.applicationName)",
      ],
      shortTitle: "Ask Dot",
      systemImageName: "mic"
    )
  }
}
