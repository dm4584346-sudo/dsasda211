import UIKit
import WebKit
import AVFoundation
import SafariServices

/// avoids the retain cycle WKUserContentController -> handler
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ t: WKScriptMessageHandler) { target = t }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        target?.userContentController(c, didReceive: m)
    }
}

/// the interface of Wave (ui/) in a WKWebView, served by the Rust core on 127.0.0.1.
/// window.WaveAndroid is emulated so bridge.js / mobile.js work unchanged.
final class WaveViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private var auth: [String: AuthViewController] = [:]
    private var loaded = false
    private var waitingForServer = false
    private var pageReady = false
    private var lastInsets: String?
    private let launchID = UUID().uuidString
    private var webContentStops = 0
    private var cardReady = false
    private var cardDeliveryInProgress = false
    private var pendingMusicCard: String?
    private var recovering = false
    private var inBackground = false
    /// 4.22.0: the sound is played natively (WavePlayer.swift); the page only drives it
    private let player = WavePlayer()

    private var base: String { "http://127.0.0.1:\(AppDelegate.port)" }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        // Discard any file left by an interrupted share from a previous launch.
        let fm = FileManager.default
        if let files = try? fm.contentsOfDirectory(at: fm.temporaryDirectory, includingPropertiesForKeys: nil) {
            for file in files where file.lastPathComponent.hasPrefix("Wave-report-") && file.pathExtension == "txt" {
                try? fm.removeItem(at: file)
            }
        }

        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.allowsAirPlayForMediaPlayback = true
        cfg.websiteDataStore = .default()
        let ucc = WKUserContentController()
        ucc.add(WeakHandler(self), name: "wave")
        ucc.add(WeakHandler(self), name: "waveAudio")
        ucc.addUserScript(WKUserScript(source: shim(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // 4.22.0: every <audio> of the page becomes a proxy of a native AVPlayer
        ucc.addUserScript(WKUserScript(source: WavePlayerShim.source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController = ucc

        webView = WKWebView(frame: view.bounds, configuration: cfg)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.backgroundColor = .black
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.allowsBackForwardNavigationGestures = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        view.addSubview(webView)

        player.sendJS = { [weak self] js in self?.run(js) }
        player.onRemote = { [weak self] a, arg in self?.remote(a, arg) }
        player.onWake = { [weak self] in self?.health { ok in if !ok { self?.revive() } } }
        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(didEnterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        nc.addObserver(self, selector: #selector(willEnterForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
        nc.addObserver(self, selector: #selector(didBecomeActive), name: UIApplication.didBecomeActiveNotification, object: nil)

        waitForServer(attempt: 0)
    }

    // MARK: start

    private func waitForServer(attempt: Int) {
        guard !loaded, !inBackground, !waitingForServer else { return }
        waitingForServer = true
        health { [weak self] ok in
            guard let self = self else { return }
            self.waitingForServer = false
            guard !self.loaded, !self.inBackground else { return }
            if ok { self.loadUI(); return }
            if attempt == 4 || attempt % 30 == 29 {
                (UIApplication.shared.delegate as? AppDelegate)?.startCore()
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + (attempt < 20 ? 0.25 : 2)) { [weak self] in
                self?.waitForServer(attempt: attempt + 1)
            }
        }
    }

    private func loadUI() {
        guard !loaded, let url = URL(string: base + "/ui/index.html?k=" + AppDelegate.key + (recovering ? "&recover=1" : "")) else { return }
        loaded = true
        pageReady = false
        lastInsets = nil
        cardReady = false
        recovering = false
        webView.load(URLRequest(url: url))
    }

    private func shim() -> String {
        let release = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        let version = release + " (" + build + ")"
        return """
        (function(){
          if (window.WaveAndroid) return;
          var post = function(m){ try { window.webkit.messageHandlers.wave.postMessage(m); } catch(e){} };
          var saved = null; try { saved = localStorage.getItem("wave.insets"); } catch(e){}
          window.__waveInsets = window.__waveInsets || \(js(initialInsets())) || saved || "0,0,0";
          try { document.documentElement.style.setProperty("--m-safe-top", (Number(String(window.__waveInsets).split(",")[0])||0) + "px"); } catch(e){}
          window.__waveLaunchID = \(js(launchID));
          document.addEventListener("wave:ready", function(){ post({t:"ui-ready"}); }, {once:true});
          var shareSerial=0;
          window.WaveAndroid = {
            key: function(){ return \(js(AppDelegate.key)); },
            version: function(){ return \(js(version)); },
            safeInsets: function(){ return window.__waveInsets; },
            media: function(j){ post({t:"media", v:String(j||"")}); },
            copy: function(s){ post({t:"copy", v:String(s||"")}); },
            shareReport: function(text){
              return new Promise(function(resolve,reject){
                if(window.__waveReportResult) return reject(Error("busy"));
                var id=++shareSerial;
                var timer=setTimeout(function(){finish(id,false)},8000);
                function finish(serial,ok){
                  if(serial!==id)return;
                  clearTimeout(timer);
                  delete window.__waveReportResult;
                  if(ok)resolve();else reject(Error("file"));
                }
                window.__waveReportResult=finish;
                post({t:"share-report",v:String(text||""),id:id});
              });
            },
            openUrl: function(u){ post({t:"open", v:String(u||"")}); },
            authWindow: function(id,u,w){ post({t:"auth", id:String(id), url:String(u||""), watch:String(w||"")}); },
            authClose: function(id){ post({t:"authClose", id:String(id)}); }
          };
          document.addEventListener("DOMContentLoaded", function(){ document.documentElement.classList.add("wave-ios"); });
        })();
        """
    }

    // MARK: safe area

    // 4.21.7: real insets already in the first frame (the collapse arrow no longer jumps from y=0)
    private func initialInsets() -> String {
        let i = view.window?.safeAreaInsets ?? UIApplication.shared.windows.first?.safeAreaInsets ?? .zero
        if i.top <= 0 { return "" }
        return "\(Int(i.top)),\(Int(i.left)),\(Int(i.right))"
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        pushInsets()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        pushInsets()
    }

    private func pushInsets() {
        let i = view.safeAreaInsets
        let v = "\(Int(i.top)),\(Int(i.left)),\(Int(i.right))"
        guard pageReady, v != lastInsets else { return }
        lastInsets = v
        run("window.__waveInsets=\(js(v));try{localStorage.setItem('wave.insets',\(js(v)))}catch(e){};try{dispatchEvent(new Event('resize'))}catch(e){}")
    }

    // MARK: JS -> native

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "waveAudio" { player.handle(message.body); return }
        guard let d = message.body as? [String: Any], let t = d["t"] as? String else { return }
        switch t {
        case "ui-ready", "share-report":
            let origin = message.frameInfo.securityOrigin
            guard message.frameInfo.isMainFrame, origin.protocol == "http", origin.host == "127.0.0.1",
                  origin.port == Int(AppDelegate.port) else { return }
            if t == "ui-ready" {
                pageReady = true
                pushInsets()
                if webContentStops > 0 {
                    run("window.wavePlaybackEvent?.('iOS · восстановлен интерфейс · \(webContentStops)')")
                }
            } else if let id = d["id"] as? Int, let text = d["v"] as? String {
                shareReport(text, id: id)
            }
        case "media": player.updateMeta(d["v"] as? String ?? "")
        case "card-ready":
            guard message.frameInfo.isMainFrame else { return }
            cardReady = true
            deliverMusicCard()
        case "share-card":
            guard message.frameInfo.isMainFrame,
                  let card = d["v"] as? String, card.utf8.count <= 10_000 else { return }
            let controller = UIActivityViewController(activityItems: [card], applicationActivities: nil)
            let presenter = topController()
            controller.popoverPresentationController?.sourceView = presenter.view
            controller.popoverPresentationController?.sourceRect = CGRect(
                x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 1, height: 1)
            presenter.present(controller, animated: true)
        case "share-artwork":
            let origin = message.frameInfo.securityOrigin
            guard message.frameInfo.isMainFrame, origin.protocol == "http", origin.host == "127.0.0.1",
                  origin.port == Int(AppDelegate.port), let encoded = d["v"] as? String,
                  encoded.utf8.count <= 5_000_000, let png = Data(base64Encoded: encoded), png.count >= 24,
                  png.starts(with: [137, 80, 78, 71, 13, 10, 26, 10]) else { return }
            let width = png[16..<20].reduce(0) { ($0 << 8) | Int($1) }
            let height = png[20..<24].reduce(0) { ($0 << 8) | Int($1) }
            guard (1...960).contains(width), (1...960).contains(height), let image = UIImage(data: png) else { return }
            let controller = UIActivityViewController(activityItems: [image], applicationActivities: nil)
            let presenter = topController()
            controller.popoverPresentationController?.sourceView = presenter.view
            controller.popoverPresentationController?.sourceRect = CGRect(
                x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 1, height: 1)
            presenter.present(controller, animated: true)
        case "copy": UIPasteboard.general.string = d["v"] as? String ?? ""
        case "open": openURL(d["v"] as? String ?? "")
        case "auth": openAuth(id: d["id"] as? String ?? "", url: d["url"] as? String ?? "")
        case "revive": revive()
        case "authClose":
            if let id = d["id"] as? String, let a = auth.removeValue(forKey: id) { a.closeFromCore() }
        default: break
        }
    }

    @available(iOS 15.0, *)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let trusted = frame.isMainFrame && origin.protocol == "http" &&
            origin.host == "127.0.0.1" && origin.port == Int(AppDelegate.port)
        decisionHandler(trusted ? .prompt : .deny)
    }

    private func shareReport(_ text: String, id: Int) {
        let finish: (Bool) -> Void = { [weak self] ok in
            self?.run("window.__waveReportResult?.(\(id),\(ok))")
        }
        let presenter = topController()
        guard !inBackground, presenter.view.window != nil, !presenter.isBeingDismissed,
              !(presenter is UIActivityViewController), !text.isEmpty,
              text.utf8.count <= 1_000_000 else { finish(false); return }
        let file = FileManager.default.temporaryDirectory
            .appendingPathComponent("Wave-report-\(UUID().uuidString).txt")
        do {
            try Data(text.utf8).write(to: file, options: [.atomic, .completeFileProtection])
        } catch { finish(false); return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = presenter.view
        sheet.popoverPresentationController?.sourceRect = CGRect(
            x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 1, height: 1)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file) }
        presenter.present(sheet, animated: true) { finish(true) }
    }

    private func openURL(_ s: String) {
        guard let url = URL(string: s), let scheme = url.scheme?.lowercased() else { return }
        // Spotify answers to http://127.0.0.1:43821 — the app must stay in the foreground, so an in-app Safari
        if (scheme == "http" || scheme == "https"), url.host?.contains("spotify.com") == true {
            let sf = SFSafariViewController(url: url)
            topController().present(sf, animated: true)
            return
        }
        UIApplication.shared.open(url)
    }

    private func openAuth(id: String, url: String) {
        guard !id.isEmpty, let u = URL(string: url) else { return }
        auth[id]?.closeFromCore()
        let a = AuthViewController(id: id, url: u)
        a.onNav = { [weak self] nav in
            self?.run("window.waveAuthNav&&waveAuthNav(\(js(id)),\(js(nav)))")
        }
        a.onClose = { [weak self] in
            self?.auth.removeValue(forKey: id)
            self?.run("window.waveAuthNav&&waveAuthNav(\(js(id)),'')")
        }
        auth[id] = a
        let nav = UINavigationController(rootViewController: a)
        nav.modalPresentationStyle = .pageSheet
        topController().present(nav, animated: true)
    }

    private func topController() -> UIViewController {
        var c: UIViewController = self
        while let p = c.presentedViewController { c = p }
        return c
    }

    // 4.21.8: the local core stopped answering (iOS kills sockets of a suspended app) -> «Нет связи с Wave / Load failed».
    // A socket restart must not discard the current document, its scroll position or its audio proxies.
    private func coreIsBack() {
        reviving = false
        if !loaded {
            if !inBackground { loadUI() }
        } else {
            run("window.__waveRevived?.()")
        }
    }
    private var reviving = false
    private func health(_ done: @escaping (Bool) -> Void) {
        guard let url = URL(string: base + "/health") else { return done(false) }
        var req = URLRequest(url: url)
        req.timeoutInterval = 1.5
        URLSession.shared.dataTask(with: req) { _, resp, _ in
            let ok = (resp as? HTTPURLResponse)?.statusCode == 200
            DispatchQueue.main.async { done(ok) }
        }.resume()
    }
    private func revive() {
        guard !reviving else { return }
        reviving = true
        health { [weak self] ok in
            guard let self = self else { return }
            if ok { self.coreIsBack(); return }
            (UIApplication.shared.delegate as? AppDelegate)?.startCore()
            self.waitAlive(attempt: 0)
        }
    }
    private func waitAlive(attempt: Int) {
        health { [weak self] ok in
            guard let self = self else { return }
            if ok {
                self.coreIsBack()
            } else if attempt < 40 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { self.waitAlive(attempt: attempt + 1) }
            } else { self.reviving = false }
        }
    }

    private func remote(_ a: String, _ arg: Int = 0) {
        run("window.waveRemote&&waveRemote(\(js(a)),\(arg))")
    }

    // MARK: background

    @objc private func didEnterBackground() {
        inBackground = true
        run("window.waveVisible&&waveVisible(false)")
    }

    @objc private func willEnterForeground() {
        if loaded { run("window.waveVisible&&waveVisible(true)") }
    }

    @objc private func didBecomeActive() {
        guard inBackground else { return }
        inBackground = false
        if !loaded { waitForServer(attempt: 0); return }
        // 4.21.8: the core may have lost its socket while suspended
        health { [weak self] ok in if !ok { self?.revive() } }
    }

    override func didReceiveMemoryWarning() {
        super.didReceiveMemoryWarning()
        if pageReady { run("window.dispatchEvent(new Event('wave:memory-pressure'))") }
    }

    // MARK: WKWebView

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard !pageReady, loaded, (error as NSError).code != NSURLErrorCancelled else { return }
        loaded = false
        recovering = webContentStops > 0
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in self?.waitForServer(attempt: 0) }
    }

    // 4.21.7: iOS killed the WebContent process (memory pressure). A bare reload() raced the local server and the social
    // session («Нет связи с Wave»); now wait for /health, reload with recover=1 so the UI returns to the last screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        cardReady = false
        // 4.22.0: the sound is not in the WebContent process any more — the track keeps playing and the restarted
        // page adopts the native player
        player.pageGone()
        webContentStops += 1
        pageReady = false
        loaded = false
        recovering = true
        waitForServer(attempt: 0)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
        let isLocal = url.host == "127.0.0.1" || url.host == "localhost"
        let scheme = url.scheme?.lowercased() ?? ""
        if navigationAction.targetFrame?.isMainFrame == true && !isLocal && scheme != "about" && scheme != "blob" && scheme != "data" {
            openURL(url.absoluteString)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = navigationAction.request.url?.absoluteString { openURL(u) }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        topController().present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Отмена", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        topController().present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText }
        a.addAction(UIAlertAction(title: "Отмена", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
        topController().present(a, animated: true)
    }

    func openMusicCard(_ token: String) {
        pendingMusicCard = token
        deliverMusicCard()
    }

    private func deliverMusicCard() {
        guard cardReady, !cardDeliveryInProgress, let token = pendingMusicCard else { return }
        cardDeliveryInProgress = true
        webView.evaluateJavaScript("if(window.openWaveCard){window.openWaveCard(\(js(token)));true}else{false}") { [weak self] value, _ in
            guard let self = self else { return }
            self.cardDeliveryInProgress = false
            if (value as? Bool) == true {
                if self.pendingMusicCard == token { self.pendingMusicCard = nil }
                self.deliverMusicCard()
            } else {
                self.cardReady = false
            }
        }
    }

    // MARK: helpers

    private func run(_ script: String) {
        guard loaded else { return }
        webView.evaluateJavaScript(script, completionHandler: nil)
    }
}

/// a JS string literal
func js(_ s: String) -> String {
    guard let d = try? JSONSerialization.data(withJSONObject: [s]),
          let t = String(data: d, encoding: .utf8) else { return "\"\"" }
    return String(t.dropFirst().dropLast())
}


