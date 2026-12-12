import UIKit
import AVFoundation

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    /// fixed port: the WebView keeps localStorage per origin, so it survives restarts
    static let port: UInt16 = 47800
    static let key: String = {
        var bytes = [UInt8](repeating: 0, count: 16)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return bytes.map { String(format: "%02x", $0) }.joined()
    }()

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // 4.22.0: only the category here; WavePlayer activates the session on the first play,
        // so opening Wave no longer stops the music of other apps
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [])

        startCore()

        let w = UIWindow(frame: UIScreen.main.bounds)
        w.backgroundColor = .black
        w.rootViewController = WaveViewController()
        w.makeKeyAndVisible()
        window = w
        application.beginReceivingRemoteControlEvents()
        return true
    }

    func application(_ app: UIApplication, open url: URL,
                     options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        guard url.scheme == "wave-ios", url.host == "card",
              url.query == nil, url.fragment == nil,
              let controller = window?.rootViewController as? WaveViewController else { return false }
        let token = String(url.path.dropFirst())
        guard token.count <= 4000,
              token.range(of: "^[A-Za-z0-9_-]+$", options: .regularExpression) != nil else { return false }
        controller.openMusicCard(token)
        return true
    }

    func startCore() {
        let fm = FileManager.default
        let base = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let data = base.appendingPathComponent("wave-data", isDirectory: true)
        try? fm.createDirectory(at: data, withIntermediateDirectories: true)
        // ui/ is copied into the root of the app bundle
        let root = Bundle.main.resourcePath ?? "."
        root.withCString { r in
            data.path.withCString { d in
                AppDelegate.key.withCString { k in
                    _ = wave_ios_start(r, d, AppDelegate.port, k)
                }
            }
        }
    }
}
