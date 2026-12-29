import UIKit
import AVFoundation
import MediaPlayer
import ImageIO

/// Wave 4.22.0: native playback engine.
///
/// Before 4.22 the sound was played by WebKit (<audio> + Web Audio + hls.js inside the WKWebView). WebKit owned the
/// audio session and the lock-screen card, suspended the AudioContext in the background and dropped the card after a
/// pause — hence the many workarounds in WaveViewController. Now every <audio> of the page is a thin proxy
/// (WavePlayerShim.swift) and the sound is played here by AVPlayer:
///  * one AVPlayer per <audio> element of the page («deck»), so the crossfade of app.js keeps working;
///  * HLS is played natively by AVPlayer (hls.js is not used on iOS);
///  * the audio session, interruptions (calls, Siri), headphones, the lock-screen card and its buttons are native
///    and work even while the page is asleep;
///  * when the page sleeps in the background and a track ends, the next track already resolved by the page
///    ("hint") is started natively; the page adopts that player when it wakes up.
final class WavePlayer: NSObject {

    // MARK: types

    private var normalizeVolume = false
    private var eqBands: [NSNumber] = []
    private var eqPreamp: Float = 0
    private var eqBoost: Float = 1
    final class Deck {
        var dsp = WaveDSP()
        var trimPadding = false
        var checkTailAfter = 30.0
        var generation = 0
        var id: String
        var sid: String
        let url: URL
        let player = AVPlayer()
        var item: AVPlayerItem?
        var wantPlay = false
        var positionAtStart = 0.0
        var lastPosition = 0.0
        var lastAdvance = ProcessInfo.processInfo.systemUptime
        var confirmedPlayback = false
        var itemHasPlayed = false
        var startupRecoveries = 0
        var watch: DispatchWorkItem?
        var volume: Float = 1
        var rate: Float = 1
        var preservesPitch = true
        var loop = false
        var everReady = false
        var ended = false
        var pendingSeek: Double?
        var seekInFlight = false
        var sk = 0
        var retryScheduled = false
        var retried = false
        var preRetries = 0
        var retryPos = 0.0
        var handoff = false
        var quietEnd = false
        var lastTick = Date.distantPast
        var lastProgress = Date.distantPast
        var itemObs: [NSKeyValueObservation] = []
        var itemNotes: [NSObjectProtocol] = []
        var playerObs: [NSKeyValueObservation] = []
        var timeObserver: Any?

        init(id: String, sid: String, url: URL) {
            self.id = id
            self.sid = sid
            self.url = url
            player.automaticallyWaitsToMinimizeStalling = true
            player.actionAtItemEnd = .pause
        }

        var ready: Bool { item?.status == .readyToPlay }
        var time: Double {
            let t = player.currentTime().seconds
            return t.isFinite ? max(0, t) : 0
        }
        /// seconds; -1 = live stream; nil = not known yet
        var duration: Double? {
            guard let it = item, it.status == .readyToPlay else { return nil }
            let d = it.duration
            if d.isIndefinite { return -1 }
            let s = d.seconds
            return s.isFinite && s > 0 ? s : nil
        }
        var isPlayingNow: Bool { player.timeControlStatus == .playing }
        var nearEnd: Bool {
            guard let d = duration, d > 0 else { return false }
            return time >= d - 0.6
        }
    }

    struct Meta {
        var state = "stopped"
        var title = ""
        var artist = ""
        var cover = ""
        var duration = 0.0
        var position = 0.0
        var liked = false
    }

    struct Hint {
        let trackID: String
        let url: URL
        let title: String
        let artist: String
        let cover: String
        let duration: Double
        let expires: Date
    }

    // MARK: wiring (set by WaveViewController)

    /// runs JavaScript in the page
    var sendJS: ((String) -> Void)?
    /// asks the page to do something (`waveRemote(action, arg)`): next / prev / like / play without a player
    var onRemote: ((String, Int) -> Void)?
    /// a lock-screen command woke the app: check that the Rust core is still alive
    var onWake: (() -> Void)?

    // MARK: state

    private var decks: [String: Deck] = [:]
    private var activeId: String?
    private var currentSid = ""
    // A replacement WebView announces an empty audio element before it restores the queue.
    private weak var retainedDeck: Deck?
    private var mediaTrackID = ""
    private var mediaWave = false
    private var meta = Meta()
    private var hint: Hint?
    private var artwork: MPMediaItemArtwork?
    private var artworkTask: URLSessionDataTask?
    private var artworkURL = ""
    private var outbox: [[String: Any]] = []
    private var flushScheduled = false
    private var sessionActive = false
    private var isBackground = false
    private var interruptedNow = false
    private var systemPaused = Set<String>()
    private var lastJsPlay = Date.distantPast
    private var pageSelecting = false
    private var lastActiveVolume: Float = 1
    private var handoffWork: DispatchWorkItem?
    private var nextWork: DispatchWorkItem?
    private var handoffSeq = 0

    override init() {
        super.init()
        isBackground = UIApplication.shared.applicationState == .background
        let nc = NotificationCenter.default
        let s = AVAudioSession.sharedInstance()
        nc.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: s)
        nc.addObserver(self, selector: #selector(routeChanged(_:)), name: AVAudioSession.routeChangeNotification, object: s)
        nc.addObserver(self, selector: #selector(mediaReset(_:)), name: AVAudioSession.mediaServicesWereResetNotification, object: s)
        nc.addObserver(self, selector: #selector(enteredBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        nc.addObserver(self, selector: #selector(enteringForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
        setupRemote()
    }

    // Short renewable subscription while a reactive scene is on screen.
    private var meterUntil: TimeInterval = 0
    private var meterTimer: Timer?
    private func requestMeter() {
        guard !isBackground else { return }
        meterUntil = ProcessInfo.processInfo.systemUptime + 1.4
        guard meterTimer == nil else { return }
        meterTimer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] timer in
            guard let self = self else { timer.invalidate(); return }
            if self.isBackground || ProcessInfo.processInfo.systemUptime >= self.meterUntil {
                timer.invalidate()
                self.meterTimer = nil
                return
            }
            guard let id = self.activeId, let deck = self.decks[id], deck.isPlayingNow else { return }
            let level = deck.dsp.visualLevel
            guard level.isFinite else { return }
            self.outbox.append(["id": id, "e": "meter", "s": ["generation": deck.generation, "visualLevel": level] as [String: Any]])
            self.flush()
        }
    }

    // MARK: page -> native

    func handle(_ body: Any) {
        guard let m = body as? [String: Any], let op = m["op"] as? String else { return }
        let id = m["id"] as? String ?? ""
        switch op {
        case "equalizer":
            eqBands = Array(((m["bands"] as? [NSNumber]) ?? []).prefix(10))
            eqPreamp = Float(num(m["pre"], 0))
            eqBoost = Float(num(m["boost"], 1))
            normalizeVolume = (m["normalize"] as? Bool) == true
            for d in decks.values {
                d.dsp.update(eqBands, preamp: eqPreamp, boost: eqBoost)
                d.dsp.enableNormalization(normalizeVolume)
            }
        case "transition":
            decks[id]?.dsp.transition(Float(num(m["bass"], 0)), lowpass: Float(num(m["lp"], 0)), highpass: Float(num(m["hp"], 0)))
        case "restoreDeck":
            guard let sid=m["sid"] as? String, sid==currentSid else { return }
            if let d=retainedDeck, d.item != nil, d.item?.status != .failed, !d.ended {
                let payload:[String:Any] = ["id":mediaTrackID, "title":meta.title, "artist":meta.artist,
                    "position":d.time, "duration":meta.duration, "playing":d.wantPlay,
                    "cover":artworkURL, "wave":mediaWave]
                if let data=try? JSONSerialization.data(withJSONObject:payload), let str=String(data:data,encoding:.utf8) {
                    sendJS?("window.__waveRetake?.(\(str))")
                    return
                }
            }
            sendJS?("window.__waveRetake?.(null)")
        case "hello": hello(m["sid"] as? String ?? "")
        case "load": load(id: id, m)
        case "hint": setHint(m)
        case "meter": requestMeter()
        case "select":
            pageSelecting = true
            lastJsPlay = Date()
            handoffWork?.cancel()
            nextWork?.cancel()
        case "active":
            if retainedDeck != nil && decks[id] == nil { return }
            guard activeId != id else { return }
            activeId = id
            refreshNowPlaying()
        default:
            guard let d = decks[id] else {
                if op != "release" { sendJS?("window.__waveNA&&__waveNA.gone(\(js(id)))") }
                return
            }
            switch op {
            case "play": jsPlay(d)
            case "pause":
                pause(d, notify: false)
            case "seek":
                d.sk = max(d.sk, Int(num(m["sk"])))
                seek(d, num(m["t"]), notifySeeking: false)
            case "quiet-end":
                d.quietEnd = (m["enabled"] as? Bool) == true
                if d.quietEnd { handoffWork?.cancel() }
                updateQuietVolume(d)
            case "vol":
                d.volume = Float(max(0, min(1, num(m["v"], 1))))
                updateQuietVolume(d)
                if d.id == activeId && d.volume > 0.05 { lastActiveVolume = d.volume }
            case "rate": setRate(d, Float(num(m["v"], 1)))
            case "pitch":
                d.preservesPitch = (m["v"] as? Bool) ?? true
                d.item?.audioTimePitchAlgorithm = d.preservesPitch ? .spectral : .varispeed
            case "loop": d.loop = (m["v"] as? Bool) ?? false
            case "release": release(d)
            default: break
            }
        }
    }

    /// the lock-screen metadata the page sends (WaveAndroid.media); the position comes from the player itself
    func updateMeta(_ json: String) {
        guard let data = json.data(using: .utf8),
              let d = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return }
        // a native hand-off plays a track the sleeping page does not know yet: keep its card
        if activeDeck()?.handoff == true || retainedDeck != nil { return }
        mediaTrackID = d["trackID"] as? String ?? ""
        mediaWave = d["wave"] as? Bool ?? false
        activeDeck()?.trimPadding = (d["trimPadding"] as? Bool) == true
        meta.state = d["state"] as? String ?? "stopped"
        meta.title = d["title"] as? String ?? ""
        meta.artist = d["artist"] as? String ?? ""
        meta.duration = num(d["duration"])
        meta.position = num(d["position"])
        meta.liked = (d["liked"] as? Bool) ?? false
        setCover(d["cover"] as? String ?? "")
        refreshNowPlaying()
    }

    /// the page is gone (WebContent process died / reload): its players become orphans until a new page adopts them
    func pageGone() {
        pageSelecting = false
        currentSid = ""
    }

    // MARK: decks

    private func hello(_ sid: String) {
        if currentSid != sid, let d=activeDeck(), d.item != nil, !d.ended {
            retainedDeck=d
            activeId=d.id
        }
        currentSid = sid
        for d in Array(decks.values) where d.sid != sid && !d.handoff {
            // the track that still plays continues; the new page adopts it if it loads the same stream
            if !d.wantPlay && d !== retainedDeck { release(d) }
        }
    }

    private func load(id: String, _ m: [String: Any]) {
        guard !id.isEmpty, let s = m["url"] as? String, let requested = URL(string: s) else { return }
        let restoring = requested.scheme == "wave-resume"
        let url: URL
        if restoring {
            guard let d=retainedDeck, m["sid"] as? String == currentSid else { return }
            url = d.url
        } else { url = requested }
        if let old = decks[id] { release(old) }
        let vol = Float(max(0, min(1, num(m["vol"], 1))))
        let rate = Float(num(m["rate"], 1))
        let pp = (m["pitch"] as? Bool) ?? (m["pp"] as? Bool) ?? true
        let loop = (m["loop"] as? Bool) ?? false

        // adopt a player of an earlier page or of a background hand-off that plays the same stream
        if let o = decks.values.first(where: { ($0.handoff || $0.sid != currentSid) && $0.url == url && (!restoring || $0 === retainedDeck) }) {
            if retainedDeck === o { retainedDeck=nil }
            decks.removeValue(forKey: o.id)
            if activeId == o.id { activeId = id }
            o.id = id
            o.generation = Int(num(m["generation"]))
            o.sid = currentSid
            o.handoff = false
            o.loop = loop
            o.volume = max(vol, o.volume)
            o.player.volume = o.volume
            if o.preservesPitch != pp {
                o.preservesPitch = pp
                o.item?.audioTimePitchAlgorithm = pp ? .spectral : .varispeed
            }
            decks[id] = o
            setRate(o, rate)
            emit(o, "adopted", ["playing": o.confirmedPlayback, "wantsPlay": o.wantPlay])
            if o.ready {
                for e in ["durationchange", "loadedmetadata", "loadeddata", "canplay", "canplaythrough"] { emit(o, e) }
            }
            emit(o, "timeupdate")
            refreshNowPlaying()
            return
        }

        let d = makeDeck(id: id, sid: currentSid, url: url)
        d.generation = Int(num(m["generation"]))
        d.volume = vol
        d.player.volume = vol
        d.rate = rate > 0 ? rate : 1
        d.preservesPitch = pp
        d.loop = loop
        decks[id] = d
        attachItem(d, at: nil)
    }

    private func makeDeck(id: String, sid: String, url: URL) -> Deck {
        let d = Deck(id: id, sid: sid, url: url)
        d.playerObs = [
            d.player.observe(\.timeControlStatus, options: [.new]) { [weak self, weak d] _, _ in
                self?.onMain { [weak self] in
                    guard let self = self, let d = d else { return }
                    self.controlStatusChanged(d)
                }
            },
        ]
        d.timeObserver = d.player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.25, preferredTimescale: 600), queue: .main) { [weak self, weak d] _ in
            guard let self = self, let d = d else { return }
            self.tick(d)
        }
        return d
    }

    private func attachItem(_ d: Deck, at start: Double?) {
        detachItem(d)
        d.retryScheduled = false
        let it = AVPlayerItem(asset: AVURLAsset(url: d.url))
        it.audioTimePitchAlgorithm = d.preservesPitch ? .spectral : .varispeed
        d.dsp = WaveDSP()
        d.dsp.enableNormalization(normalizeVolume)
        d.dsp.update(eqBands, preamp: eqPreamp, boost: eqBoost)
        d.item = it
        let asset = it.asset
        if !d.url.absoluteString.lowercased().contains(".m3u8") {
            asset.loadValuesAsynchronously(forKeys: ["tracks"]) { [weak d, weak it] in
                DispatchQueue.main.async {
                    guard let d = d, let it = it, d.item === it,
                          asset.statusOfValue(forKey: "tracks", error: nil) == .loaded,
                          let track = asset.tracks(withMediaType: .audio).first else { return }
                    _ = d.dsp.attach(it, track: track)
                }
            }
        }
        d.everReady = false
        d.confirmedPlayback = false
        d.itemHasPlayed = false
        d.ended = false
        if let s = start, s > 0 { d.pendingSeek = s } else { d.pendingSeek = nil }
        d.itemObs = [
            it.observe(\.status, options: [.new]) { [weak self, weak d] _, _ in
                self?.onMain { [weak self] in
                    guard let self = self, let d = d, d.item === it else { return }
                    self.itemStatusChanged(d)
                }
            },
            it.observe(\.isPlaybackLikelyToKeepUp, options: [.new]) { [weak self, weak d] _, _ in
                self?.onMain { [weak self] in
                    guard let self = self, let d = d, d.item === it, d.everReady, it.isPlaybackLikelyToKeepUp else { return }
                    self.emit(d, "canplaythrough")
                }
            },
            it.observe(\.loadedTimeRanges, options: [.new]) { [weak self, weak d] _, _ in
                self?.onMain { [weak self] in
                    guard let self = self, let d = d, d.item === it else { return }
                    if Date().timeIntervalSince(d.lastProgress) < 1 { return }
                    d.lastProgress = Date()
                    self.emit(d, "progress")
                }
            },
            it.observe(\.duration, options: [.new]) { [weak self, weak d] _, _ in
                self?.onMain { [weak self] in
                    guard let self = self, let d = d, d.item === it, d.everReady else { return }
                    self.emit(d, "durationchange")
                    self.refreshNowPlaying()
                }
            },
        ]
        let nc = NotificationCenter.default
        d.itemNotes = [
            nc.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: it, queue: .main) { [weak self, weak d] _ in
                guard let self = self, let d = d, d.item === it else { return }
                self.didEnd(d)
            },
            nc.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: it, queue: .main) { [weak self, weak d] n in
                guard let self = self, let d = d, d.item === it else { return }
                let err = n.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error
                self.failed(d, err?.localizedDescription)
            },
        ]
        d.player.replaceCurrentItem(with: it)
    }

    private func detachItem(_ d: Deck) {
        d.watch?.cancel()
        d.watch = nil
        d.itemObs.forEach { $0.invalidate() }
        d.itemObs = []
        d.itemNotes.forEach { NotificationCenter.default.removeObserver($0) }
        d.itemNotes = []
        d.item = nil
        d.seekInFlight = false
    }

    private func release(_ d: Deck) {
        if retainedDeck === d { retainedDeck=nil }
        d.wantPlay = false
        d.player.pause()
        detachItem(d)
        d.playerObs.forEach { $0.invalidate() }
        d.playerObs = []
        if let o = d.timeObserver { d.player.removeTimeObserver(o) }
        d.timeObserver = nil
        d.player.replaceCurrentItem(with: nil)
        if decks[d.id] === d { decks.removeValue(forKey: d.id) }
        systemPaused.remove(d.id)
        refreshNowPlaying()
    }

    // MARK: transport

    private func jsPlay(_ d: Deck) {
        // A foreground play request may arrive without an interruption-ended
        // notification. Only clear the block if iOS grants the session again.
        if interruptedNow && !isBackground {
            ensureSession(force: true)
            if sessionActive {
                interruptedNow = false
                systemPaused.removeAll()
            }
        }
        pageSelecting = false
        if retainedDeck != nil { activeId = d.id; retainedDeck=nil }
        lastJsPlay = Date()
        handoffWork?.cancel()
        nextWork?.cancel()
        // the page plays something itself: players it did not adopt are not needed any more
        for o in Array(decks.values) where o !== d && (o.handoff || o.sid != currentSid) { release(o) }
        play(d)
    }

    private func play(_ d: Deck) {
        systemPaused.remove(d.id)
        if d.ended {
            d.ended = false
            d.player.seek(to: .zero)
        }
        if !d.wantPlay { d.startupRecoveries = 0 }
        d.wantPlay = true
        start(d)
        refreshNowPlaying()
    }

    private func pause(_ d: Deck, notify: Bool) {
        if activeDeck() === d {
            handoffWork?.cancel()
            nextWork?.cancel()
        }
        d.wantPlay = false
        d.confirmedPlayback = false
        d.watch?.cancel()
        d.watch = nil
        systemPaused.remove(d.id)
        d.player.pause()
        if notify { emit(d, "pause") }
        refreshNowPlaying()
    }

    private func start(_ d: Deck) {
        guard d.wantPlay, !interruptedNow else { return }
        ensureSession()
        if d.watch == nil {
            d.positionAtStart = d.pendingSeek ?? d.time
            d.lastPosition = d.positionAtStart
            d.lastAdvance = ProcessInfo.processInfo.systemUptime
            watchProgress(d)
        }
        if d.pendingSeek != nil || d.seekInFlight { return }
        if #available(iOS 16.0, *) { d.player.defaultRate = d.rate }
        d.player.rate = d.rate
    }

    private func watchProgress(_ d: Deck) {
        let work = DispatchWorkItem { [weak self, weak d] in
            guard let self = self, let d = d, self.decks[d.id] === d,
                  d.wantPlay, !self.interruptedNow, !d.ended else { return }
            d.watch = nil
            let now = ProcessInfo.processInfo.systemUptime
            let timeout = d.itemHasPlayed ? 12.0 : 4.0
            guard !d.retryScheduled, now - d.lastAdvance >= timeout else {
                self.watchProgress(d)
                return
            }
            if d.startupRecoveries == 0 {
                d.startupRecoveries = 1
                let position = d.pendingSeek ?? d.time
                self.emit(d, "waiting")
                self.ensureSession(force: true)
                self.attachItem(d, at: position)
                self.start(d)
            } else {
                self.pause(d, notify: false)
                self.emit(d, "error", ["code": 2, "msg": "Playback clock stopped advancing"])
            }
        }
        d.watch = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: work)
    }

    private func setRate(_ d: Deck, _ v: Float) {
        guard v > 0, v.isFinite else { return }
        d.rate = v
        if #available(iOS 16.0, *) { d.player.defaultRate = v }
        if d.wantPlay && d.player.rate != 0 { d.player.rate = v }
        refreshNowPlaying()
    }

    private func seek(_ d: Deck, _ t: Double, notifySeeking: Bool) {
        guard t.isFinite else { return }
        let to = max(0, t)
        d.ended = false
        if notifySeeking { emit(d, "seeking", ["t": to]) }
        if !d.ready {
            d.pendingSeek = to
            return
        }
        doSeek(d, to, then: nil)
    }

    private func doSeek(_ d: Deck, _ t: Double, then: (() -> Void)?) {
        d.checkTailAfter = max(30, t + 13)
        let time = CMTime(seconds: t, preferredTimescale: 1000)
        let serial = d.sk
        guard let item = d.item else { return }
        d.seekInFlight = true
        d.player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self, weak d] finished in
            self?.onMain { [weak self] in
                guard let self = self, let d = d, d.item === item, d.sk == serial else { return }
                d.seekInFlight = false
                d.positionAtStart = d.time
                d.lastPosition = d.time
                d.lastAdvance = ProcessInfo.processInfo.systemUptime
                self.emit(d, "seeked")
                guard finished else {
                    if d.wantPlay { self.start(d) }
                    return
                }
                self.emit(d, "timeupdate")
                self.refreshNowPlaying()
                if let then = then { then() }
                else if d.wantPlay && d.player.timeControlStatus == .paused { self.start(d) }
            }
        }
    }

    // MARK: player callbacks

    private func itemStatusChanged(_ d: Deck) {
        guard let it = d.item else { return }
        switch it.status {
        case .readyToPlay:
            guard !d.everReady else { return }
            d.everReady = true
            d.preRetries = 0
            for e in ["durationchange", "loadedmetadata", "loadeddata", "canplay"] { emit(d, e) }
            if it.isPlaybackLikelyToKeepUp { emit(d, "canplaythrough") }
            if let p = d.pendingSeek {
                d.pendingSeek = nil
                doSeek(d, p) { [weak self, weak d] in
                    guard let self = self, let d = d, d.wantPlay else { return }
                    self.start(d)
                }
            } else if d.wantPlay {
                start(d)
            }
            refreshNowPlaying()
        case .failed:
            failed(d, it.error?.localizedDescription)
        default:
            break
        }
    }

    private func controlStatusChanged(_ d: Deck) {
        guard decks[d.id] === d else { return }
        if d.wantPlay && !d.ended && !d.nearEnd &&
            d.player.timeControlStatus != .playing {
            d.confirmedPlayback = false
            emit(d, "waiting")
        }
        refreshNowPlaying()
    }

    private func updateQuietVolume(_ deck: Deck) {
        let factor: Float
        if deck.quietEnd, let duration = deck.duration, duration > 0 {
            let timeLeft = (duration - deck.time) / Double(max(0.1, deck.rate))
            factor = Float(max(0, min(1, timeLeft / 12)))
        } else {
            factor = 1
        }
        let target = deck.volume * factor
        if abs(deck.player.volume - target) > 0.001 { deck.player.volume = target }
    }

    private func tick(_ d: Deck) {
        guard decks[d.id] === d, d.wantPlay, d.isPlayingNow, !d.seekInFlight else { return }
        let position = d.time
        if position > d.lastPosition + 0.015 {
            let now = ProcessInfo.processInfo.systemUptime
            d.lastAdvance = now
            d.lastPosition = position
            if !d.confirmedPlayback && position > d.positionAtStart + 0.06 {
                d.confirmedPlayback = true
                d.itemHasPlayed = true
                emit(d, "playing")
                refreshNowPlaying()
            }
            if position > d.positionAtStart + 30 { d.startupRecoveries = 0 }
        }
        // The WebView may be suspended while the screen is locked.
        if isBackground, d.trimPadding, !d.loop, !d.quietEnd, !d.ended,
           d.confirmedPlayback, activeDeck() === d, position >= d.checkTailAfter,
           let length = d.duration, length.isFinite, length - position >= 15,
           d.dsp.silentSeconds >= 12 {
            d.player.pause()
            didEnd(d)
            return
        }
        if d.quietEnd { updateQuietVolume(d) }
        if d.retried && d.time > d.retryPos + 30 { d.retried = false }
        let gap = isBackground ? 1.0 : 0.25
        if Date().timeIntervalSince(d.lastTick) < gap - 0.03 { return }
        d.lastTick = Date()
        emit(d, "timeupdate")
    }

    private func didEnd(_ d: Deck) {
        guard decks[d.id] === d else { return }
        let quietEnd = d.quietEnd
        if d.loop && !quietEnd {
            doSeek(d, 0) { [weak self, weak d] in
                guard let self = self, let d = d, d.wantPlay else { return }
                self.start(d)
            }
            return
        }
        d.ended = true
        d.watch?.cancel()
        d.watch = nil
        d.confirmedPlayback = false
        let was = d.wantPlay
        d.wantPlay = false
        emit(d, "timeupdate")
        if was { emit(d, "pause") }
        emit(d, "ended")
        let wasActive = activeDeck() === d
        refreshNowPlaying()
        if quietEnd {
            d.quietEnd = false
            updateQuietVolume(d)
            if wasActive { hint = nil }
        } else if wasActive && was && !d.handoff {
            scheduleHandoff(after: d)
        }
    }

    private func failed(_ d: Deck, _ message: String?) {
        guard decks[d.id] === d, let item = d.item, !d.retryScheduled else { return }
        let delay: TimeInterval
        let position: Double?
        if d.everReady && !d.retried {
            d.retried = true
            d.retryPos = d.time
            position = d.retryPos
            delay = 1.0
        } else if !d.everReady && d.preRetries < 3 {
            d.preRetries += 1
            delay = [0.4, 1.2, 2.5][d.preRetries - 1]
            position = nil
        } else {
            pause(d, notify: false)
            emit(d, "error", ["code": d.everReady ? 2 : 4, "msg": message ?? ""])
            return
        }
        let seekSerial = d.sk
        d.retryScheduled = true
        if d.wantPlay { emit(d, "waiting") }
        onWake?()
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self, weak d, weak item] in
            guard let self = self, let d = d, let item = item,
                  self.decks[d.id] === d, d.item === item else { return }
            let target = d.sk == seekSerial ? (position ?? d.pendingSeek) : (d.pendingSeek ?? d.time)
            self.attachItem(d, at: target)
            if d.wantPlay { self.start(d) }
        }
        refreshNowPlaying()

    }

    // MARK: background hand-off

    private func setHint(_ m: [String: Any]) {
        guard let s = m["url"] as? String, !s.isEmpty, let url = URL(string: s) else {
            hint = nil
            return
        }
        hint = Hint(trackID: m["trackID"] as? String ?? "", url: url,
                    title: m["title"] as? String ?? "",
                    artist: m["artist"] as? String ?? "",
                    cover: m["cover"] as? String ?? "",
                    duration: num(m["duration"]),
                    expires: Date().addingTimeInterval(max(5, num(m["ttl"], 120))))
    }

    /// a track ended while the page sleeps: if the page does not start the next one within 1.5 s, start it here
    private func scheduleHandoff(after d: Deck) {
        guard isBackground, let h = hint, h.expires > Date(), h.url != d.url else { return }
        let endedAt = Date()
        handoffWork?.cancel()
        let w = DispatchWorkItem { [weak self] in
            guard let self = self, self.lastJsPlay < endedAt, self.isBackground else { return }
            self.startHandoff()
        }
        handoffWork = w
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5, execute: w)
    }

    private func startHandoff() {
        guard let h = hint, h.expires > Date() else { return }
        hint = nil
        let prev = activeDeck()
        handoffSeq += 1
        let d = makeDeck(id: "native-\(handoffSeq)", sid: currentSid, url: h.url)
        d.handoff = true
        d.rate = prev?.rate ?? 1
        d.preservesPitch = prev?.preservesPitch ?? true
        d.volume = lastActiveVolume
        d.player.volume = d.volume
        for o in decks.values where o.wantPlay {
            pause(o, notify: true)
        }
        decks[d.id] = d
        attachItem(d, at: nil)
        activeId = d.id
        mediaTrackID = h.trackID
        meta = Meta(state: "playing", title: h.title, artist: h.artist, cover: meta.cover,
                    duration: h.duration, position: 0, liked: false)
        setCover(h.cover)
        play(d)
    }

    // MARK: lock screen

    private func activeDeck() -> Deck? {
        if let id = activeId, let d = decks[id] { return d }
        return decks.values.first { $0.wantPlay }
    }

    private func refreshNowPlaying() {
        let center = MPNowPlayingInfoCenter.default()
        let d = activeDeck()
        if meta.state == "stopped" && !(d?.wantPlay ?? false) {
            if d == nil { center.nowPlayingInfo = nil }
            if d == nil { return }
        }
        if d == nil && meta.title.isEmpty { return }
        var dur = meta.duration, pos = meta.position, rate = 0.0, live = false
        if let d = d {
            if let du = d.duration {
                if du < 0 { live = true } else { dur = du }
            }
            pos = d.time
            rate = d.isPlayingNow && d.confirmedPlayback ? Double(d.player.rate) : 0
        }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: meta.title,
            MPMediaItemPropertyArtist: meta.artist,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: dur > 0 ? min(pos, dur) : pos,
            MPNowPlayingInfoPropertyPlaybackRate: rate,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
            MPNowPlayingInfoPropertyIsLiveStream: live,
        ]
        if dur > 0 && !live { info[MPMediaItemPropertyPlaybackDuration] = dur }
        if let a = artwork { info[MPMediaItemPropertyArtwork] = a }
        center.nowPlayingInfo = info
        let rc = MPRemoteCommandCenter.shared()
        rc.likeCommand.isActive = meta.liked
        rc.changePlaybackPositionCommand.isEnabled = !live
    }

    private func setCover(_ s: String) {
        guard s != artworkURL else { return }
        artworkURL = s
        artworkTask?.cancel()
        artworkTask = nil
        artwork = nil
        guard !s.isEmpty, let url = URL(string: s) else { return }
        // Lock screen art needs only one small raster, even for an animated or high-res cover.
        artworkTask = URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let data = data, let source = CGImageSourceCreateWithData(data as CFData, nil) else { return }
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: 640
            ]
            guard let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return }
            let img = UIImage(cgImage: cg)
            DispatchQueue.main.async {
                guard let self = self, self.artworkURL == s else { return }
                self.artwork = MPMediaItemArtwork(boundsSize: img.size) { _ in img }
                self.refreshNowPlaying()
            }
        }
        artworkTask?.resume()
    }

    private func setupRemote() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.isEnabled = true
        c.pauseCommand.isEnabled = true
        c.togglePlayPauseCommand.isEnabled = true
        c.nextTrackCommand.isEnabled = true
        c.previousTrackCommand.isEnabled = true
        c.changePlaybackPositionCommand.isEnabled = true
        c.skipForwardCommand.isEnabled = false
        c.skipBackwardCommand.isEnabled = false
        c.seekForwardCommand.isEnabled = false
        c.seekBackwardCommand.isEnabled = false
        c.likeCommand.isEnabled = true
        c.likeCommand.localizedTitle = "Нравится"

        c.playCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.onMain { [weak self] in _ = self?.remotePlay() }
            return .success
        }
        c.pauseCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.onMain { [weak self] in _ = self?.remotePause() }
            return .success
        }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.onMain { [weak self] in
                guard let self = self else { return }
                if self.decks.values.contains(where: { $0.wantPlay }) { _ = self.remotePause() }
                else { _ = self.remotePlay() }
            }
            return .success
        }
        c.nextTrackCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.onMain { [weak self] in self?.remoteNext() }
            return .success
        }
        c.previousTrackCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            if let d = self.activeDeck(), d.time > 4 {
                self.seek(d, 0, notifySeeking: true)
            } else {
                self.onRemote?("prev", 0)
            }
            return .success
        }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            guard let self = self, let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            if let d = self.activeDeck() {
                self.seek(d, e.positionTime, notifySeeking: true)
            } else {
                self.onRemote?("seek", Int(e.positionTime * 1000))
            }
            return .success
        }
        c.likeCommand.addTarget { [weak self] _ in
            guard let self = self else { return .success }
            self.meta.liked.toggle()
            self.refreshNowPlaying()
            self.onWake?()
            self.onRemote?("like", 0)
            return .success
        }
    }

    private func remotePlay() -> MPRemoteCommandHandlerStatus {
        onWake?()
        if !pageSelecting, let d = activeDeck(), d.item != nil, d.item?.status != .failed {
            play(d)
            emit(d, "play")
        } else {
            // no player yet (fresh start, the page was reloaded): the page starts the track
            ensureSession()
            onRemote?("play", 0)
        }
        return .success
    }

    private func remotePause() -> MPRemoteCommandHandlerStatus {
        handoffWork?.cancel()
        nextWork?.cancel()
        let playing = decks.values.filter { $0.wantPlay || systemPaused.contains($0.id) }
        for d in playing { pause(d, notify: true) }
        onRemote?("pause", 0)
        return .success
    }

    private func remoteNext() {
        onRemote?("next", 0)
        guard isBackground else { return }
        // the page may be asleep: start the track it resolved ahead if it does not react
        let at = Date()
        nextWork?.cancel()
        let w = DispatchWorkItem { [weak self] in
            guard let self = self, self.lastJsPlay < at, self.isBackground else { return }
            self.startHandoff()
        }
        nextWork = w
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5, execute: w)
    }

    // MARK: audio session

    func ensureSession(force: Bool = false) {
        guard force || !sessionActive else { return }
        let s = AVAudioSession.sharedInstance()
        do {
            if s.category != .playback || s.mode != .default {
                try s.setCategory(.playback, mode: .default, options: [])
            }
            try s.setActive(true)
            sessionActive = true
        } catch {
            sessionActive = false
            NSLog("[wave] audio session: \(error)")
        }
    }

    @objc private func interrupted(_ n: Notification) {
        guard let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        onMain { [weak self] in
            guard let self = self else { return }
            if type == .began {
                self.interruptedNow = true
                self.sessionActive = false
                // AVPlayer is paused by the system; controlStatusChanged tells the page
                self.handoffWork?.cancel()
                self.nextWork?.cancel()
                for d in self.decks.values where d.wantPlay {
                    self.pause(d, notify: true)
                    self.systemPaused.insert(d.id)
                }
                self.refreshNowPlaying()
            } else {
                self.interruptedNow = false
                let opts = AVAudioSession.InterruptionOptions(rawValue: (n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt) ?? 0)
                guard opts.contains(.shouldResume) else { self.systemPaused.removeAll(); return }
                self.ensureSession(force: true)
                let ids = self.systemPaused
                self.systemPaused.removeAll()
                for id in ids {
                    guard let d = self.decks[id] else { continue }
                    self.play(d)
                    self.emit(d, "play")
                }
            }
        }
    }

    @objc private func routeChanged(_ n: Notification) {
        guard let raw = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: raw),
              reason == .oldDeviceUnavailable else { return }
        onMain { [weak self] in
            guard let self = self else { return }
            self.handoffWork?.cancel()
            self.nextWork?.cancel()
            self.systemPaused.removeAll()
            for d in self.decks.values where d.wantPlay { self.pause(d, notify: true) }
        }
    }

    @objc private func mediaReset(_ n: Notification) {
        onMain { [weak self] in
            guard let self = self else { return }
            self.sessionActive = false
            for d in Array(self.decks.values) {
                self.emit(d, "error", ["code": 2, "msg": "media services were reset"])
                self.release(d)
            }
        }
    }

    @objc private func enteredBackground() {
        isBackground = true
        // 4.22.1: WebKit may drop the shared audio session when the page is hidden — take it back and keep playing
        guard decks.values.contains(where: { $0.wantPlay }) else { return }
        ensureSession(force: true)
        for d in decks.values where d.wantPlay && !d.isPlayingNow { start(d) }
        for delay in [0.5, 1.5, 3.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                guard let self = self, self.isBackground, !self.interruptedNow else { return }
                for d in self.decks.values where d.wantPlay && d.ready && !d.isPlayingNow && d.player.timeControlStatus == .paused {
                    self.ensureSession(force: true)
                    self.start(d)
                }
            }
        }
    }

    @objc private func enteringForeground() {
        isBackground = false
        handoffWork?.cancel()
        nextWork?.cancel()
        refreshNowPlaying()
        // the page may have slept: give it the real positions at once
        for d in decks.values {
            if d.wantPlay && !interruptedNow && d.player.timeControlStatus == .paused && !d.ended {
                ensureSession(force: true)
                start(d)
            }
            emit(d, "timeupdate")
        }
    }

    // MARK: native -> page

    private func state(_ d: Deck) -> [String: Any] {
        var s: [String: Any] = ["t": d.time, "rs": readyState(d), "sk": d.sk, "generation": d.generation]
        if let du = d.duration { s["d"] = du }
        if let it = d.item {
            s["buf"] = ranges(it.loadedTimeRanges)
            s["sk2"] = ranges(it.seekableTimeRanges)
        }
        return s
    }

    private func readyState(_ d: Deck) -> Int {
        guard let it = d.item, it.status == .readyToPlay else { return 0 }
        if it.isPlaybackLikelyToKeepUp || it.isPlaybackBufferFull { return 4 }
        if it.isPlaybackBufferEmpty { return 2 }
        return 3
    }

    private func ranges(_ v: [NSValue]) -> [[Double]] {
        v.compactMap { value -> [Double]? in
            let r = value.timeRangeValue
            let a = r.start.seconds, b = CMTimeRangeGetEnd(r).seconds
            return a.isFinite && b.isFinite ? [a, b] : nil
        }
    }

    private func emit(_ d: Deck, _ e: String, _ extra: [String: Any] = [:]) {
        var s = state(d)
        if e == "timeupdate", d.id == activeId, d.player.rate > 0 { s["visualLevel"] = d.dsp.visualLevel }
        for (k, v) in extra { s[k] = v }
        outbox.append(["id": d.id, "e": e, "s": s])
        guard !flushScheduled else { return }
        flushScheduled = true
        DispatchQueue.main.async { [weak self] in self?.flush() }
    }

    private func flush() {
        flushScheduled = false
        guard !outbox.isEmpty else { return }
        let list = outbox
        outbox = []
        guard JSONSerialization.isValidJSONObject(list),
              let data = try? JSONSerialization.data(withJSONObject: list),
              let json = String(data: data, encoding: .utf8) else { return }
        sendJS?("window.__waveNA&&__waveNA.ev(\(json))")
    }

    // MARK: helpers

    private func onMain(_ f: @escaping () -> Void) {
        if Thread.isMainThread { f() } else { DispatchQueue.main.async(execute: f) }
    }

    private func num(_ v: Any?, _ fallback: Double = 0) -> Double {
        guard let n = v as? NSNumber else { return fallback }
        let d = n.doubleValue
        return d.isFinite ? d : fallback
    }
}
