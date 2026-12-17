// MAX Downloader（Mac）
// ・アプリの中のブラウザで動画を開き、そのまま音声（WAV）・映像を保存する
// ・音声は配信されている一番良い音をそのまま展開して WAV に（再圧縮なし）
// ・映像は一番高い解像度の元データをそのまま束ねる（再圧縮なし）
// ・部品（yt-dlp・ffmpeg・deno）はアプリの中に入っている。外部への送信はしない
import Cocoa
import WebKit
import UniformTypeIdentifiers

let appName = "MAX Downloader"
let bundleID = "jp.yuito.maxdownloader"
let home = FileManager.default.homeDirectoryForCurrentUser
let homeURL = URL(string: "https://www.youtube.com/")!
let safariUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15"
let supportDir = home.appendingPathComponent("Library/Application Support/MAX Downloader")
let logURL = home.appendingPathComponent("Library/Logs/MAX Downloader.log")
let releaseBase = "https://github.com/arumonwizard-star/apps/releases/download/max-downloader"

func log(_ s: String) {
    let f = DateFormatter(); f.dateFormat = "MM/dd HH:mm:ss"
    let line = "[\(f.string(from: Date()))] \(s)\n"
    if let h = try? FileHandle(forWritingTo: logURL) {
        h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); try? h.close()
    } else {
        try? FileManager.default.createDirectory(at: logURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? line.write(to: logURL, atomically: true, encoding: .utf8)
    }
}

// 全角を半角に
func halfwidth(_ s: String) -> String {
    (s.applyingTransform(.fullwidthToHalfwidth, reverse: false) ?? s).replacingOccurrences(of: "　", with: " ")
}

// 動画のページなら、その動画だけを指すアドレスにする
func videoURL(_ u: URL?) -> URL? {
    guard let u = u, let host = u.host?.lowercased() else { return nil }
    let c = URLComponents(url: u, resolvingAgainstBaseURL: false)
    if host.hasSuffix("youtu.be") {
        let id = u.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        return id.isEmpty ? nil : URL(string: "https://www.youtube.com/watch?v=\(id)")
    }
    guard host.hasSuffix("youtube.com") else { return nil }
    if u.path == "/watch", let v = c?.queryItems?.first(where: { $0.name == "v" })?.value, !v.isEmpty {
        return URL(string: "https://www.youtube.com/watch?v=\(v)")
    }
    for p in ["/shorts/", "/live/"] where u.path.hasPrefix(p) {
        let id = String(u.path.dropFirst(p.count)).split(separator: "/").first.map(String.init) ?? ""
        if !id.isEmpty { return URL(string: "https://www.youtube.com/watch?v=\(id)") }
    }
    return nil
}

// 再生リストの ID（一覧のページ、またはリストの中の動画のページ）
func playlistID(_ u: URL?) -> String? {
    guard let u = u, let host = u.host?.lowercased(), host.hasSuffix("youtube.com") else { return nil }
    guard u.path == "/watch" || u.path == "/playlist" else { return nil }
    let v = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "list" })?.value
    return (v?.isEmpty == false) ? v : nil
}

struct Entry { let id: String; let title: String; let duration: Double? }

func durationText(_ d: Double?) -> String {
    guard let d = d, d > 0 else { return "" }
    let t = Int(d.rounded()); let h = t / 3600, m = (t % 3600) / 60, sec = t % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, sec) : String(format: "%d:%02d", m, sec)
}

func cleanName(_ t: String) -> String {
    var s = t
    if let r = s.range(of: #"^\(\d+\)\s*"#, options: .regularExpression) { s.removeSubrange(r) }
    if s.hasSuffix(" - YouTube") { s = String(s.dropLast(10)) }
    s = s.replacingOccurrences(of: "/", with: "／").replacingOccurrences(of: ":", with: "：")
    s = s.trimmingCharacters(in: .whitespacesAndNewlines)
    return s.isEmpty || s == "YouTube" ? "音声" : String(s.prefix(120))
}

enum Kind { case audio, video }

struct Job {
    let kind: Kind
    let url: URL
    let dest: URL
}

final class FlippedView: NSView { override var isFlipped: Bool { true } }

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, NSTextFieldDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var address = NSTextField()
    var backBtn = NSButton(), fwdBtn = NSButton(), reloadBtn = NSButton()
    var audioBtn = NSButton(), videoBtn = NSButton()
    var bar = NSView(), hud = NSVisualEffectView(), spinner = NSProgressIndicator(), hudLabel = NSTextField(labelWithString: "読み込み中")
    var hudTimer: Timer?, doneTimer: Timer?
    var urlObs: NSKeyValueObservation?, loadObs: NSKeyValueObservation?, progObs: NSKeyValueObservation?
    var backObs: NSKeyValueObservation?, fwdObs: NSKeyValueObservation?

    let runningVersion = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "1.0"
    var queue: [Job] = []
    var running: Process?
    var jobProgress: Double = 0
    var pageLoading = false
    var listLoading = false
    var failCount = 0
    var picker: NSWindow?
    var pickerBoxes: [NSButton] = []
    var pickerAll = NSButton()
    var pickerCount = NSTextField(labelWithString: "")
    var editingAddress = false

    var binDir: URL { Bundle.main.resourceURL!.appendingPathComponent("bin") }
    var ytdlp: URL { supportDir.appendingPathComponent("bin/yt-dlp") }

    // MARK: 起動
    func applicationDidFinishLaunching(_ n: Notification) {
        try? FileManager.default.createDirectory(at: supportDir, withIntermediateDirectories: true)
        if let a = try? FileManager.default.attributesOfItem(atPath: logURL.path), (a[.size] as? Int ?? 0) > 300_000,
           let d = try? Data(contentsOf: logURL) { try? Data(d.suffix(150_000)).write(to: logURL) }
        log("起動 版\(runningVersion)")
        NSApp.appearance = NSAppearance(named: .darkAqua)
        cleanupWork()
        prepareTools()
        buildMenu()
        buildWindow()
        let last = UserDefaults.standard.string(forKey: "lastURL").flatMap(URL.init(string:))
        webView.load(URLRequest(url: last ?? homeURL))
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        Timer.scheduledTimer(withTimeInterval: 600, repeats: true) { [weak self] _ in self?.checkUpdate() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 60) { [weak self] in self?.checkUpdate() }
    }
    // MARK: X-FILE から呼ばれる（maxdownloader://save?v=動画ID&kind=video&name=名前）：確認なしですぐ保存を始める
    func application(_ app: NSApplication, open urls: [URL]) {
        DispatchQueue.main.async { [weak self] in for u in urls { self?.handleScheme(u) } }
    }
    func handleScheme(_ u: URL) {
        guard u.scheme == "maxdownloader", let c = URLComponents(url: u, resolvingAgainstBaseURL: false) else { return }
        var q: [String: String] = [:]
        for i in c.queryItems ?? [] { if let v = i.value, q[i.name] == nil { q[i.name] = v } }
        guard let v = q["v"], v.range(of: "^[A-Za-z0-9_-]{6,20}$", options: .regularExpression) != nil,
              let yt = URL(string: "https://www.youtube.com/watch?v=\(v)") else { log("X-FILE からの呼び出しを無視（動画IDが不正）: \(u.absoluteString)"); return }
        let kind: Kind = q["kind"] == "audio" ? .audio : .video
        let key = kind == .audio ? "audioDir" : "videoDir"
        let dir = UserDefaults.standard.url(forKey: key) ?? home.appendingPathComponent(kind == .audio ? "Music" : "Movies")
        let ext = kind == .audio ? "wav" : "mp4"
        let base = cleanName(q["name"] ?? v)
        var dest = dir.appendingPathComponent("\(base).\(ext)")
        var n = 2
        while FileManager.default.fileExists(atPath: dest.path) || queue.contains(where: { $0.dest == dest }) {
            dest = dir.appendingPathComponent("\(base) \(n).\(ext)"); n += 1   // 同じ名前があっても、上書きせず別の名前にする
        }
        queue.append(Job(kind: kind, url: yt, dest: dest))
        log("X-FILE から予約: \(kind == .audio ? "音声" : "映像") \(yt.absoluteString) → \(dest.path)")
        jobProgress = 0
        refreshIndicator()
        startNext()
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { running == nil && queue.isEmpty }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows f: Bool) -> Bool { window.makeKeyAndOrderFront(nil); return true }
    func windowWillClose(_ n: Notification) {
        if running == nil && queue.isEmpty { NSApp.terminate(nil) }
    }
    func applicationWillTerminate(_ n: Notification) {
        running?.terminate()
        cleanupWork()
    }

    // 部品の用意（yt-dlp は自分で新しくなるので、書き換えられる場所に写す）
    func prepareTools() {
        let fm = FileManager.default
        let bundled = binDir.appendingPathComponent("yt-dlp")
        try? fm.createDirectory(at: ytdlp.deletingLastPathComponent(), withIntermediateDirectories: true)
        let bv = (try? String(contentsOf: binDir.appendingPathComponent("yt-dlp.version"), encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let cv = (try? String(contentsOf: supportDir.appendingPathComponent("bin/yt-dlp.version"), encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !fm.isExecutableFile(atPath: ytdlp.path) || bv.compare(cv, options: .numeric) == .orderedDescending {
            try? fm.removeItem(at: ytdlp)
            do {
                try fm.copyItem(at: bundled, to: ytdlp)
                try? bv.write(to: supportDir.appendingPathComponent("bin/yt-dlp.version"), atomically: true, encoding: .utf8)
                log("yt-dlp を用意 \(bv)")
            } catch { log("yt-dlp の用意に失敗: \(error)") }
        }
        // 1日1回、裏で新しくする
        let last = UserDefaults.standard.double(forKey: "ytdlpUpdated")
        if Date().timeIntervalSince1970 - last > 20 * 3600 {
            DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 5) { [weak self] in self?.updateYtdlp() }
        }
    }
    func updateYtdlp() {
        let p = Process()
        p.executableURL = ytdlp
        p.arguments = ["-U"]
        let pipe = Pipe(); p.standardOutput = pipe; p.standardError = pipe
        do { try p.run() } catch { log("yt-dlp 更新を開始できず: \(error)"); return }
        let out = String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
        p.waitUntilExit()
        log("yt-dlp 更新: \(out.split(separator: "\n").last ?? "")")
        if p.terminationStatus == 0 {
            let v = Process(); v.executableURL = ytdlp; v.arguments = ["--version"]
            let vp = Pipe(); v.standardOutput = vp
            if (try? v.run()) != nil {
                let s = String(data: vp.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                v.waitUntilExit()
                if !s.isEmpty { try? s.write(to: supportDir.appendingPathComponent("bin/yt-dlp.version"), atomically: true, encoding: .utf8) }
            }
            DispatchQueue.main.async { UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "ytdlpUpdated") }
        }
    }
    func cleanupWork() {
        try? FileManager.default.removeItem(at: supportDir.appendingPathComponent("work"))
    }

    // MARK: 画面
    func symbolButton(_ name: String, _ action: Selector) -> NSButton {
        let b = NSButton(image: NSImage(systemSymbolName: name, accessibilityDescription: nil)!, target: self, action: action)
        b.bezelStyle = .texturedRounded; b.isBordered = false
        b.contentTintColor = NSColor(white: 0.85, alpha: 1)
        b.refusesFirstResponder = true
        b.translatesAutoresizingMaskIntoConstraints = false
        b.widthAnchor.constraint(equalToConstant: 28).isActive = true
        return b
    }
    func textButton(_ title: String, _ action: Selector) -> NSButton {
        let b = NSButton(title: title, target: self, action: action)
        b.bezelStyle = .rounded
        b.controlSize = .regular
        b.refusesFirstResponder = true
        b.translatesAutoresizingMaskIntoConstraints = false
        return b
    }

    func buildWindow() {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = appName
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.minSize = NSSize(width: 720, height: 420)
        window.center()
        window.setFrameAutosaveName("MaxDownloaderMain")
        window.backgroundColor = NSColor(white: 0.1, alpha: 1)

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        cfg.preferences.isElementFullscreenEnabled = true
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = false
        cfg.mediaTypesRequiringUserActionForPlayback = []
        webView = WKWebView(frame: .zero, configuration: cfg)
        webView.customUserAgent = safariUA
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true
        webView.underPageBackgroundColor = NSColor(white: 0.1, alpha: 1)

        let root = NSView(); root.wantsLayer = true
        window.contentView = root

        // 上の帯（信号の右から）
        let top = NSView(); top.wantsLayer = true
        top.layer?.backgroundColor = NSColor(white: 0.13, alpha: 1).cgColor
        top.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(top)

        backBtn = symbolButton("chevron.left", #selector(goBack))
        fwdBtn = symbolButton("chevron.right", #selector(goForward))
        reloadBtn = symbolButton("arrow.clockwise", #selector(reload))

        address.placeholderString = ""
        address.font = .systemFont(ofSize: 13)
        address.bezelStyle = .roundedBezel
        address.focusRingType = .none
        address.delegate = self
        address.cell?.lineBreakMode = .byTruncatingTail
        address.cell?.usesSingleLineMode = true
        address.target = self; address.action = #selector(addressEntered)
        address.translatesAutoresizingMaskIntoConstraints = false

        audioBtn = textButton("音声保存", #selector(saveAudio))
        videoBtn = textButton("映像保存", #selector(saveVideo))
        audioBtn.keyEquivalent = ""; videoBtn.keyEquivalent = ""

        let ver = NSTextField(labelWithString: "版 \(runningVersion)")
        ver.font = .systemFont(ofSize: 10); ver.textColor = NSColor(white: 0.45, alpha: 1)
        ver.translatesAutoresizingMaskIntoConstraints = false

        [backBtn, fwdBtn, reloadBtn, address, audioBtn, videoBtn, ver].forEach { top.addSubview($0) }

        webView.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(webView)

        NSLayoutConstraint.activate([
            top.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            top.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            top.topAnchor.constraint(equalTo: root.topAnchor),
            top.heightAnchor.constraint(equalToConstant: 52),

            backBtn.leadingAnchor.constraint(equalTo: top.leadingAnchor, constant: 84),
            fwdBtn.leadingAnchor.constraint(equalTo: backBtn.trailingAnchor, constant: 2),
            reloadBtn.leadingAnchor.constraint(equalTo: fwdBtn.trailingAnchor, constant: 2),
            address.leadingAnchor.constraint(equalTo: reloadBtn.trailingAnchor, constant: 8),
            audioBtn.leadingAnchor.constraint(equalTo: address.trailingAnchor, constant: 10),
            videoBtn.leadingAnchor.constraint(equalTo: audioBtn.trailingAnchor, constant: 6),
            ver.leadingAnchor.constraint(equalTo: videoBtn.trailingAnchor, constant: 10),
            ver.trailingAnchor.constraint(equalTo: top.trailingAnchor, constant: -12),
            address.heightAnchor.constraint(equalToConstant: 26),

            webView.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            webView.topAnchor.constraint(equalTo: top.bottomAnchor),
        ])
        for v in [backBtn, fwdBtn, reloadBtn, address, audioBtn, videoBtn, ver] as [NSView] {
            v.centerYAnchor.constraint(equalTo: top.centerYAnchor, constant: 0).isActive = true
        }
        audioBtn.setContentHuggingPriority(.required, for: .horizontal)
        videoBtn.setContentHuggingPriority(.required, for: .horizontal)
        ver.setContentHuggingPriority(.required, for: .horizontal)

        // 読み込み中・保存中：上端の細いバー＋上部中央の表示
        bar.wantsLayer = true
        bar.layer?.backgroundColor = NSColor.systemBlue.cgColor
        bar.translatesAutoresizingMaskIntoConstraints = false
        bar.alphaValue = 0
        root.addSubview(bar)
        NSLayoutConstraint.activate([
            bar.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            bar.topAnchor.constraint(equalTo: webView.topAnchor),
            bar.heightAnchor.constraint(equalToConstant: 2),
        ])
        hud.material = .hudWindow; hud.state = .active; hud.blendingMode = .withinWindow
        hud.wantsLayer = true; hud.layer?.cornerRadius = 14
        hud.translatesAutoresizingMaskIntoConstraints = false
        hud.alphaValue = 0
        spinner.style = .spinning; spinner.controlSize = .small
        spinner.translatesAutoresizingMaskIntoConstraints = false
        hudLabel.font = .monospacedDigitSystemFont(ofSize: 12, weight: .medium); hudLabel.textColor = .white
        hudLabel.translatesAutoresizingMaskIntoConstraints = false
        hud.addSubview(spinner); hud.addSubview(hudLabel)
        root.addSubview(hud)
        NSLayoutConstraint.activate([
            hud.centerXAnchor.constraint(equalTo: root.centerXAnchor),
            hud.topAnchor.constraint(equalTo: webView.topAnchor, constant: 10),
            hud.heightAnchor.constraint(equalToConstant: 28),
            spinner.leadingAnchor.constraint(equalTo: hud.leadingAnchor, constant: 10),
            spinner.centerYAnchor.constraint(equalTo: hud.centerYAnchor),
            hudLabel.leadingAnchor.constraint(equalTo: spinner.trailingAnchor, constant: 6),
            hudLabel.trailingAnchor.constraint(equalTo: hud.trailingAnchor, constant: -12),
            hudLabel.centerYAnchor.constraint(equalTo: hud.centerYAnchor),
        ])

        urlObs = webView.observe(\.url, options: [.new]) { [weak self] _, _ in self?.urlChanged() }
        loadObs = webView.observe(\.isLoading, options: [.new]) { [weak self] wv, _ in
            self?.pageLoading = wv.isLoading; self?.refreshIndicator()
        }
        progObs = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] _, _ in self?.refreshIndicator() }
        backObs = webView.observe(\.canGoBack, options: [.new]) { [weak self] wv, _ in self?.backBtn.isEnabled = wv.canGoBack }
        fwdObs = webView.observe(\.canGoForward, options: [.new]) { [weak self] wv, _ in self?.fwdBtn.isEnabled = wv.canGoForward }
        backBtn.isEnabled = false; fwdBtn.isEnabled = false
        urlChanged()
    }

    func urlChanged() {
        if !editingAddress { address.stringValue = webView.url?.absoluteString ?? "" }
        let ok = videoURL(webView.url) != nil || playlistID(webView.url) != nil
        audioBtn.isEnabled = ok; videoBtn.isEnabled = ok
        if let u = webView.url, u.scheme?.hasPrefix("http") == true { UserDefaults.standard.set(u.absoluteString, forKey: "lastURL") }
    }

    // 表示の切り替え（短い待ちでは出さない）
    func refreshIndicator() {
        doneTimer?.invalidate(); doneTimer = nil
        let saving = running != nil || !queue.isEmpty
        let busy = saving || pageLoading || listLoading
        if saving {
            let n = queue.count + (running != nil ? 1 : 0)
            let pct = Int((jobProgress * 100).rounded())
            hudLabel.stringValue = n > 1 ? "保存中 \(pct)%  残り\(n)件" : "保存中 \(pct)%"
            hudLabel.textColor = .white
            spinner.isHidden = false
            setBar(max(0.03, jobProgress), color: .systemBlue)
        } else if pageLoading || listLoading {
            hudLabel.stringValue = "読み込み中"
            hudLabel.textColor = .white
            spinner.isHidden = false
            setBar(listLoading ? 0.3 : max(0.05, webView.estimatedProgress), color: .systemBlue)
        }
        if busy {
            if hud.alphaValue < 0.5 && hudTimer == nil {
                hudTimer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: false) { [weak self] _ in
                    guard let self = self else { return }
                    self.hudTimer = nil
                    guard self.running != nil || !self.queue.isEmpty || self.pageLoading || self.listLoading else { return }
                    self.spinner.startAnimation(nil)
                    self.fade(1)
                }
            }
        } else {
            hudTimer?.invalidate(); hudTimer = nil
            fade(0) { [weak self] in self?.spinner.stopAnimation(nil) }
        }
    }
    func setBar(_ p: Double, color: NSColor) {
        bar.layer?.backgroundColor = color.cgColor
        let w = bar.bounds.width
        let s = CGFloat(min(1, max(0, p)))
        // transform だけで伸ばす（左端を基準に）
        var t = CATransform3DMakeTranslation(-w * (1 - s) / 2, 0, 0)
        t = CATransform3DScale(t, s, 1, 1)
        CATransaction.begin(); CATransaction.setAnimationDuration(0.25)
        bar.layer?.transform = t
        CATransaction.commit()
    }
    func fade(_ a: CGFloat, done: (() -> Void)? = nil) {
        NSAnimationContext.runAnimationGroup({ c in
            c.duration = 0.2
            hud.animator().alphaValue = a
            bar.animator().alphaValue = a
        }, completionHandler: done)
    }
    func flash(_ text: String, _ color: NSColor) {
        hudTimer?.invalidate(); hudTimer = nil
        spinner.stopAnimation(nil); spinner.isHidden = true
        hudLabel.stringValue = text
        hudLabel.textColor = color
        setBar(1, color: color == .white ? .systemGreen : color)
        fade(1)
        doneTimer?.invalidate()
        doneTimer = Timer.scheduledTimer(withTimeInterval: color == .white ? 2.0 : 4.0, repeats: false) { [weak self] _ in
            guard let self = self else { return }
            self.doneTimer = nil
            if self.running == nil && self.queue.isEmpty && !self.pageLoading && !self.listLoading { self.fade(0) } else { self.refreshIndicator() }
        }
    }

    // MARK: アドレス欄
    func controlTextDidBeginEditing(_ n: Notification) { editingAddress = true }
    func controlTextDidEndEditing(_ n: Notification) {
        editingAddress = false
        DispatchQueue.main.async { [weak self] in self?.urlChanged() }
    }
    @objc func addressEntered() {
        var s = halfwidth(address.stringValue).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return }
        var url: URL?
        if s.contains(" ") || !s.contains(".") {
            var c = URLComponents(string: "https://www.youtube.com/results")!
            c.queryItems = [URLQueryItem(name: "search_query", value: s)]
            url = c.url
        } else {
            if !s.lowercased().hasPrefix("http") { s = "https://" + s }
            url = URL(string: s)
        }
        if let u = url { webView.load(URLRequest(url: u)) }
        window.makeFirstResponder(webView)
    }
    @objc func focusAddress() { window.makeFirstResponder(address); address.currentEditor()?.selectAll(nil) }

    // MARK: 操作
    @objc func goBack() { webView.goBack() }
    @objc func goForward() { webView.goForward() }
    @objc func reload() { webView.reload() }
    @objc func goHome() { webView.load(URLRequest(url: homeURL)) }
    @objc func zoomIn() { webView.pageZoom = min(3, webView.pageZoom + 0.1) }
    @objc func zoomOut() { webView.pageZoom = max(0.5, webView.pageZoom - 0.1) }
    @objc func zoomReset() { webView.pageZoom = 1 }
    @objc func showMain() { window.makeKeyAndOrderFront(nil) }
    @objc func saveAudio() { askSave(.audio) }
    @objc func saveVideo() { askSave(.video) }

    func askSave(_ kind: Kind) {
        window.makeFirstResponder(webView)
        guard picker == nil, !listLoading else { return }
        if let pl = playlistID(webView.url) { loadPlaylist(pl, kind); return }
        guard let u = videoURL(webView.url) else { return }
        askSaveOne(kind, url: u, name: cleanName(webView.title ?? ""))
    }

    func askSaveOne(_ kind: Kind, url u: URL, name: String) {
        let panel = NSSavePanel()
        panel.canCreateDirectories = true
        panel.isExtensionHidden = false
        let key = kind == .audio ? "audioDir" : "videoDir"
        if kind == .audio {
            panel.allowedContentTypes = [UTType.wav]
            panel.nameFieldStringValue = name + ".wav"
            panel.directoryURL = UserDefaults.standard.url(forKey: key) ?? home.appendingPathComponent("Music")
        } else {
            panel.allowedContentTypes = [UTType.mpeg4Movie]
            panel.nameFieldStringValue = name + ".mp4"
            panel.directoryURL = UserDefaults.standard.url(forKey: key) ?? home.appendingPathComponent("Movies")
        }
        panel.beginSheetModal(for: window) { [weak self] r in
            guard let self = self, r == .OK, let dest = panel.url else { return }
            UserDefaults.standard.set(dest.deletingLastPathComponent(), forKey: key)
            self.queue.append(Job(kind: kind, url: u, dest: dest))
            log("予約: \(kind == .audio ? "音声" : "映像") \(u.absoluteString) → \(dest.path)")
            self.jobProgress = 0
            self.refreshIndicator()
            self.startNext()
        }
    }

    func finishBatch(_ lastError: String?) {
        let n = failCount
        failCount = 0
        if n == 0 { flash("保存完了", .white) }
        else if n == 1, let e = lastError { flash(e, .systemRed) }
        else { flash("\(n)件 保存失敗", .systemRed) }
    }

    // MARK: 再生リスト
    func loadPlaylist(_ list: String, _ kind: Kind) {
        // リストの中の動画のページなら、そのページのアドレスのまま渡す（おまかせミックスにも対応）
        var target = "https://www.youtube.com/playlist?list=\(list)"
        if let u = webView.url, u.path == "/watch",
           let v = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "v" })?.value, !v.isEmpty {
            target = "https://www.youtube.com/watch?v=\(v)&list=\(list)"
        }
        let currentID = videoURL(webView.url).flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "v" })?.value }
        listLoading = true
        refreshIndicator()
        exportCookies { [weak self] cookieFile in
            guard let self = self else { return }
            let deno = self.binDir.appendingPathComponent("deno").path
            var args = ["--flat-playlist", "-J", "--no-warnings", "--no-config", "--yes-playlist",
                        "--js-runtimes", "deno:\(deno)"]
            if let c = cookieFile { args += ["--cookies", c.path] }
            args.append(target)
            let p = Process()
            p.executableURL = self.ytdlp
            p.arguments = args
            var env = ProcessInfo.processInfo.environment
            env["PATH"] = self.binDir.path + ":/usr/bin:/bin"
            p.environment = env
            let out = Pipe(), err = Pipe()
            p.standardOutput = out; p.standardError = err
            log("一覧の読み込み: \(target)")
            DispatchQueue.global(qos: .userInitiated).async {
                var title = "", entries: [Entry] = []
                if (try? p.run()) != nil {
                    var data = Data()
                    let errData = err.fileHandleForReading
                    DispatchQueue.global().async { _ = errData.readDataToEndOfFile() }
                    data = out.fileHandleForReading.readDataToEndOfFile()
                    p.waitUntilExit()
                    if let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                        title = (j["title"] as? String) ?? ""
                        for e in (j["entries"] as? [[String: Any]]) ?? [] {
                            guard let id = e["id"] as? String, !id.isEmpty else { continue }
                            let t = (e["title"] as? String) ?? ""
                            if t == "[Private video]" || t == "[Deleted video]" { continue }
                            entries.append(Entry(id: id, title: t.isEmpty ? id : t, duration: e["duration"] as? Double))
                        }
                    }
                }
                if let c = cookieFile { try? FileManager.default.removeItem(at: c) }
                DispatchQueue.main.async {
                    self.listLoading = false
                    log("一覧: \(title)（\(entries.count)件）")
                    if entries.isEmpty { self.flash("読み込み失敗", .systemRed); return }
                    self.refreshIndicator()
                    self.showPicker(title: title, entries: entries, kind: kind, currentID: currentID)
                }
            }
        }
    }

    func showPicker(title: String, entries: [Entry], kind: Kind, currentID: String?) {
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 580, height: 560), styleMask: [.titled, .resizable], backing: .buffered, defer: false)
        w.minSize = NSSize(width: 420, height: 320)
        let root = NSView(); w.contentView = root

        let head = NSTextField(labelWithString: title.isEmpty ? "再生リスト" : title)
        head.font = .systemFont(ofSize: 15, weight: .semibold)
        head.lineBreakMode = .byTruncatingTail
        head.translatesAutoresizingMaskIntoConstraints = false

        pickerAll = NSButton(checkboxWithTitle: "すべて", target: self, action: #selector(pickerToggleAll))
        pickerAll.state = .on
        pickerAll.refusesFirstResponder = true
        pickerAll.translatesAutoresizingMaskIntoConstraints = false

        let stack = NSStackView(); stack.orientation = .vertical; stack.alignment = .leading; stack.spacing = 2
        stack.translatesAutoresizingMaskIntoConstraints = false
        pickerBoxes = []
        var currentRow: NSView?
        for (i, e) in entries.enumerated() {
            let row = NSView(); row.translatesAutoresizingMaskIntoConstraints = false
            let b = NSButton(checkboxWithTitle: e.title, target: self, action: #selector(pickerChanged))
            b.state = .on; b.tag = i; b.refusesFirstResponder = true
            b.lineBreakMode = .byTruncatingTail
            b.translatesAutoresizingMaskIntoConstraints = false
            b.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            if e.id == currentID { b.font = .systemFont(ofSize: NSFont.systemFontSize, weight: .semibold); currentRow = row }
            let d = NSTextField(labelWithString: durationText(e.duration))
            d.font = .monospacedDigitSystemFont(ofSize: 12, weight: .regular); d.textColor = .secondaryLabelColor
            d.translatesAutoresizingMaskIntoConstraints = false
            d.setContentHuggingPriority(.required, for: .horizontal)
            d.setContentCompressionResistancePriority(.required, for: .horizontal)
            row.addSubview(b); row.addSubview(d)
            NSLayoutConstraint.activate([
                row.heightAnchor.constraint(equalToConstant: 24),
                b.leadingAnchor.constraint(equalTo: row.leadingAnchor),
                b.centerYAnchor.constraint(equalTo: row.centerYAnchor),
                d.leadingAnchor.constraint(greaterThanOrEqualTo: b.trailingAnchor, constant: 10),
                d.trailingAnchor.constraint(equalTo: row.trailingAnchor),
                d.centerYAnchor.constraint(equalTo: row.centerYAnchor),
            ])
            stack.addArrangedSubview(row)
            row.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
            pickerBoxes.append(b)
        }
        let doc = FlippedView(); doc.translatesAutoresizingMaskIntoConstraints = false
        doc.addSubview(stack)
        let scroll = NSScrollView(); scroll.translatesAutoresizingMaskIntoConstraints = false
        scroll.hasVerticalScroller = true; scroll.drawsBackground = false; scroll.borderType = .noBorder
        scroll.documentView = doc
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: doc.leadingAnchor, constant: 4),
            stack.trailingAnchor.constraint(equalTo: doc.trailingAnchor, constant: -8),
            stack.topAnchor.constraint(equalTo: doc.topAnchor, constant: 4),
            stack.bottomAnchor.constraint(equalTo: doc.bottomAnchor, constant: -4),
            doc.leadingAnchor.constraint(equalTo: scroll.contentView.leadingAnchor),
            doc.trailingAnchor.constraint(equalTo: scroll.contentView.trailingAnchor),
            doc.topAnchor.constraint(equalTo: scroll.contentView.topAnchor),
        ])

        pickerCount.font = .monospacedDigitSystemFont(ofSize: 12, weight: .regular)
        pickerCount.textColor = .secondaryLabelColor
        pickerCount.translatesAutoresizingMaskIntoConstraints = false
        let cancel = NSButton(title: "キャンセル", target: self, action: #selector(pickerCancel))
        cancel.keyEquivalent = "\u{1b}"
        let save = NSButton(title: kind == .audio ? "音声保存" : "映像保存", target: self, action: #selector(pickerSave))
        save.keyEquivalent = "\r"
        save.identifier = NSUserInterfaceItemIdentifier(kind == .audio ? "audio" : "video")
        [cancel, save].forEach { $0.bezelStyle = .rounded; $0.translatesAutoresizingMaskIntoConstraints = false }

        let sep1 = NSBox(); sep1.boxType = .separator; sep1.translatesAutoresizingMaskIntoConstraints = false
        let sep2 = NSBox(); sep2.boxType = .separator; sep2.translatesAutoresizingMaskIntoConstraints = false
        [head, pickerAll, sep1, scroll, sep2, pickerCount, cancel, save].forEach { root.addSubview($0) }
        NSLayoutConstraint.activate([
            head.topAnchor.constraint(equalTo: root.topAnchor, constant: 16),
            head.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 18),
            head.trailingAnchor.constraint(lessThanOrEqualTo: root.trailingAnchor, constant: -18),
            pickerAll.topAnchor.constraint(equalTo: head.bottomAnchor, constant: 12),
            pickerAll.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 18),
            sep1.topAnchor.constraint(equalTo: pickerAll.bottomAnchor, constant: 8),
            sep1.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 14),
            sep1.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -14),
            scroll.topAnchor.constraint(equalTo: sep1.bottomAnchor, constant: 4),
            scroll.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 14),
            scroll.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -10),
            sep2.topAnchor.constraint(equalTo: scroll.bottomAnchor, constant: 4),
            sep2.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 14),
            sep2.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -14),
            save.topAnchor.constraint(equalTo: sep2.bottomAnchor, constant: 12),
            save.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -14),
            save.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -16),
            cancel.trailingAnchor.constraint(equalTo: save.leadingAnchor, constant: -8),
            cancel.centerYAnchor.constraint(equalTo: save.centerYAnchor),
            pickerCount.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 18),
            pickerCount.centerYAnchor.constraint(equalTo: save.centerYAnchor),
        ])
        pickerEntries = entries
        pickerTitle = title
        picker = w
        pickerChanged()
        window.beginSheet(w)
        if let r = currentRow {
            DispatchQueue.main.async { w.layoutIfNeeded(); r.scrollToVisible(r.bounds.insetBy(dx: 0, dy: -60)) }
        }
    }
    var pickerEntries: [Entry] = []
    var pickerTitle = ""

    @objc func pickerToggleAll() {
        let allOn = pickerBoxes.allSatisfy { $0.state == .on }
        pickerBoxes.forEach { $0.state = allOn ? .off : .on }
        pickerChanged()
    }
    @objc func pickerChanged() {
        let n = pickerBoxes.filter { $0.state == .on }.count
        pickerAll.allowsMixedState = true
        pickerAll.state = n == pickerBoxes.count ? .on : (n == 0 ? .off : .mixed)
        pickerCount.stringValue = "\(n)／\(pickerBoxes.count)件"
        (picker?.contentView?.subviews.first { ($0 as? NSButton)?.keyEquivalent == "\r" } as? NSButton)?.isEnabled = n > 0
    }
    func closePicker() {
        if let p = picker { window.endSheet(p); p.orderOut(nil) }
        picker = nil; pickerBoxes = []
    }
    @objc func pickerCancel() { closePicker() }
    @objc func pickerSave(_ sender: NSButton) {
        let kind: Kind = sender.identifier?.rawValue == "audio" ? .audio : .video
        let chosen = pickerBoxes.filter { $0.state == .on }.map { pickerEntries[$0.tag] }
        let listName = cleanName(pickerTitle.isEmpty ? "再生リスト" : pickerTitle)
        closePicker()
        guard !chosen.isEmpty else { return }
        if chosen.count == 1, let u = URL(string: "https://www.youtube.com/watch?v=\(chosen[0].id)") {
            askSaveOne(kind, url: u, name: cleanName(chosen[0].title)); return
        }
        // 保存先（その中にリスト名のフォルダを作る）
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true; panel.canChooseFiles = false
        panel.canCreateDirectories = true; panel.allowsMultipleSelection = false
        panel.prompt = "保存"
        let key = kind == .audio ? "audioDir" : "videoDir"
        panel.directoryURL = UserDefaults.standard.url(forKey: key) ?? home.appendingPathComponent(kind == .audio ? "Music" : "Movies")
        panel.beginSheetModal(for: window) { [weak self] r in
            guard let self = self, r == .OK, let base = panel.url else { return }
            UserDefaults.standard.set(base, forKey: key)
            let fm = FileManager.default
            let folder = base.appendingPathComponent(listName, isDirectory: true)
            do { try fm.createDirectory(at: folder, withIntermediateDirectories: true) }
            catch { log("フォルダを作れず: \(error)"); self.flash("保存失敗", .systemRed); return }
            let ext = kind == .audio ? "wav" : "mp4"
            var used = Set<String>()
            var added = 0
            for e in chosen {
                guard let u = URL(string: "https://www.youtube.com/watch?v=\(e.id)") else { continue }
                let base = cleanName(e.title)
                var name = base, k = 2
                while used.contains(name.lowercased()) { name = "\(base) (\(k))"; k += 1 }
                used.insert(name.lowercased())
                let dest = folder.appendingPathComponent("\(name).\(ext)")
                if fm.fileExists(atPath: dest.path) { continue }   // 保存済みは飛ばす（途中から再開できる）
                self.queue.append(Job(kind: kind, url: u, dest: dest))
                added += 1
            }
            log("予約: 再生リスト \(listName) \(added)件 → \(folder.path)")
            if added == 0 { self.flash("保存完了", .white); return }
            self.jobProgress = 0
            self.refreshIndicator()
            self.startNext()
        }
    }

    // MARK: 保存の実行
    func startNext() {
        guard running == nil, !queue.isEmpty else { return }
        let job = queue.removeFirst()
        jobProgress = 0
        refreshIndicator()
        exportCookies { [weak self] cookieFile in self?.run(job, cookieFile: cookieFile) }
    }

    // アプリのブラウザのログイン状態を、その場だけ渡す（終わったら消す）
    func exportCookies(_ done: @escaping (URL?) -> Void) {
        webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
            let keep = cookies.filter { c in
                let d = c.domain.lowercased()
                return d.hasSuffix("youtube.com") || d.hasSuffix("google.com")
            }
            guard !keep.isEmpty else { done(nil); return }
            var s = "# Netscape HTTP Cookie File\n"
            for c in keep {
                let dom = c.domain
                let sub = dom.hasPrefix(".") ? "TRUE" : "FALSE"
                let exp = Int(c.expiresDate?.timeIntervalSince1970 ?? Date().addingTimeInterval(86400).timeIntervalSince1970)
                let prefix = c.isHTTPOnly ? "#HttpOnly_" : ""
                s += "\(prefix)\(dom)\t\(sub)\t\(c.path)\t\(c.isSecure ? "TRUE" : "FALSE")\t\(exp)\t\(c.name)\t\(c.value)\n"
            }
            let dir = supportDir.appendingPathComponent("work")
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            let f = dir.appendingPathComponent("c-\(UUID().uuidString).txt")
            FileManager.default.createFile(atPath: f.path, contents: s.data(using: .utf8), attributes: [.posixPermissions: 0o600])
            done(f)
        }
    }

    func run(_ job: Job, cookieFile: URL?) {
        let fm = FileManager.default
        let work = supportDir.appendingPathComponent("work/\(UUID().uuidString)")
        try? fm.createDirectory(at: work, withIntermediateDirectories: true)
        let deno = binDir.appendingPathComponent("deno").path
        var args = [
            "--no-playlist", "--newline", "--no-color", "--no-mtime", "--no-config",
            "--progress-template", "download:P %(progress._percent_str)s",
            "--js-runtimes", "deno:\(deno)",
            "--ffmpeg-location", binDir.path,
            "--paths", "temp:\(work.path)",
            "-o", work.appendingPathComponent("src.%(ext)s").path,
        ]
        if let c = cookieFile { args += ["--cookies", c.path] }
        switch job.kind {
        case .audio:
            // 一番良い音声をそのまま取る（このあと WAV へ展開するだけで、圧縮はかけない）
            args += ["-f", "bestaudio/best", "-S", "acodec,abr,asr"]
        case .video:
            // 一番高い解像度・コマ数を優先し、同じなら編集ソフトで開きやすい形式を選ぶ（どれも再圧縮なし）
            args += ["-f", "bv*+ba/b", "-S", "res,fps,hdr:12,vcodec:avc,acodec:aac,br", "--merge-output-format", "mp4"]
        }
        args.append(job.url.absoluteString)

        let p = Process()
        p.executableURL = ytdlp
        p.arguments = args
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = binDir.path + ":/usr/bin:/bin"
        env["DENO_NO_UPDATE_CHECK"] = "1"
        p.environment = env
        p.currentDirectoryURL = work
        let out = Pipe(), err = Pipe()
        p.standardOutput = out; p.standardError = err
        var stage = 0
        var errText = ""
        let stages = job.kind == .video ? 2 : 1
        out.fileHandleForReading.readabilityHandler = { [weak self] h in
            let d = h.availableData
            guard !d.isEmpty, let s = String(data: d, encoding: .utf8) else { return }
            for line in s.split(whereSeparator: \.isNewline) {
                let l = String(line)
                if l.hasPrefix("[download] Destination:") { stage += 1 }
                if l.hasPrefix("P ") {
                    let num = Double(l.dropFirst(2).trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "%", with: "")) ?? 0
                    let st = max(1, min(stage, stages))
                    let part = 0.9 / Double(stages)
                    let v = part * Double(st - 1) + part * num / 100
                    DispatchQueue.main.async { [weak self] in
                        guard let self = self else { return }
                        if v > self.jobProgress { self.jobProgress = v; self.refreshIndicator() }
                    }
                } else {
                    log("  \(l)")
                }
            }
        }
        err.fileHandleForReading.readabilityHandler = { h in
            let d = h.availableData
            guard !d.isEmpty, let s = String(data: d, encoding: .utf8) else { return }
            errText += s
            s.split(whereSeparator: \.isNewline).forEach { log("  ! \($0)") }
        }
        p.terminationHandler = { [weak self] proc in
            out.fileHandleForReading.readabilityHandler = nil
            err.fileHandleForReading.readabilityHandler = nil
            if let c = cookieFile { try? fm.removeItem(at: c) }
            let ok = proc.terminationStatus == 0
            DispatchQueue.global(qos: .userInitiated).async {
                var result: Bool = false
                if ok { result = self?.finish(job, work: work) ?? false }
                try? fm.removeItem(at: work)
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    self.running = nil
                    if result {
                        log("完了: \(job.dest.path)")
                        self.jobProgress = 1
                        if self.queue.isEmpty { self.finishBatch(nil) } else { self.refreshIndicator() }
                    } else {
                        log("失敗（終了コード \(proc.terminationStatus)）")
                        self.failCount += 1
                        let msg = errText.contains("Sign in") || errText.contains("confirm") ? "保存失敗 ログインが必要" : "保存失敗"
                        if self.queue.isEmpty { self.finishBatch(msg) } else { self.refreshIndicator() }
                    }
                    self.startNext()
                    if !self.window.isVisible && self.running == nil && self.queue.isEmpty { NSApp.terminate(nil) }
                }
            }
        }
        do {
            running = p
            log("開始: \(job.kind == .audio ? "音声" : "映像") \(job.url.absoluteString)")
            try p.run()
        } catch {
            running = nil
            log("開始できず: \(error)")
            flash("保存失敗", .systemRed)
            if let c = cookieFile { try? fm.removeItem(at: c) }
            DispatchQueue.main.async { [weak self] in self?.startNext() }
        }
    }

    // 仕上げ（音声は WAV へ展開、映像はそのまま移す）。保存先に置くのは出来上がってから
    func finish(_ job: Job, work: URL) -> Bool {
        let fm = FileManager.default
        guard let files = try? fm.contentsOfDirectory(at: work, includingPropertiesForKeys: nil),
              let src = files.first(where: { $0.lastPathComponent.hasPrefix("src.") && !$0.pathExtension.contains("part") }) else {
            log("取得したファイルが見つからない"); return false
        }
        var made = src
        if job.kind == .audio {
            DispatchQueue.main.async { [weak self] in self?.jobProgress = 0.93; self?.refreshIndicator() }
            let wav = work.appendingPathComponent("out.wav")
            let f = Process()
            f.executableURL = binDir.appendingPathComponent("ffmpeg")
            // 24bit で展開（元の音の細かさを切り捨てない）。サンプリング周波数は元のまま
            f.arguments = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", src.path,
                           "-map", "0:a:0", "-vn", "-c:a", "pcm_s24le", "-map_metadata", "-1", wav.path]
            let ep = Pipe(); f.standardError = ep
            do { try f.run() } catch { log("ffmpeg を開始できず: \(error)"); return false }
            let e = String(data: ep.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
            f.waitUntilExit()
            if !e.isEmpty { log("  ffmpeg: \(e)") }
            guard f.terminationStatus == 0, fm.fileExists(atPath: wav.path) else { return false }
            made = wav
        }
        do {
            if fm.fileExists(atPath: job.dest.path) { try fm.removeItem(at: job.dest) }
            try fm.moveItem(at: made, to: job.dest)
            return true
        } catch { log("保存先に置けず: \(error)"); return false }
    }

    // MARK: ブラウザ
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        // 新しい窓で開くリンクは同じ画面で開く
        if let u = a.request.url { w.load(URLRequest(url: u)) }
        return nil
    }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(.allow)
    }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { urlChanged() }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { log("ページが落ちたので再読み込み"); w.reload() }

    // MARK: メニュー
    func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let top = NSMenuItem(); let m = NSMenu(title: title)
            items.forEach { m.addItem($0) }; top.submenu = m; main.addItem(top); return m
        }
        func item(_ t: String, _ a: Selector?, _ k: String = "", _ mods: NSEvent.ModifierFlags = [.command], target: AnyObject? = nil) -> NSMenuItem {
            let i = NSMenuItem(title: t, action: a, keyEquivalent: k); i.keyEquivalentModifierMask = mods; i.target = target; return i
        }
        _ = add(appName, [
            item("\(appName)について", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            item("\(appName)を非表示", #selector(NSApplication.hide(_:)), "h"),
            item("ほかを非表示", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("すべてを表示", #selector(NSApplication.unhideAllApplications(_:))),
            .separator(),
            item("\(appName)を終了", #selector(NSApplication.terminate(_:)), "q"),
        ])
        _ = add("ファイル", [
            item("音声保存", #selector(saveAudio), "s", target: self),
            item("映像保存", #selector(saveVideo), "s", [.command, .shift], target: self),
            .separator(),
            item("アドレス", #selector(focusAddress), "l", target: self),
        ])
        _ = add("編集", [
            item("取り消し", Selector(("undo:")), "z"),
            item("やり直し", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("カット", #selector(NSText.cut(_:)), "x"),
            item("コピー", #selector(NSText.copy(_:)), "c"),
            item("ペースト", #selector(NSText.paste(_:)), "v"),
            item("すべてを選択", #selector(NSText.selectAll(_:)), "a"),
        ])
        _ = add("表示", [
            item("ホーム", #selector(goHome), "1", [.command, .shift], target: self),
            item("再読み込み", #selector(reload), "r", target: self),
            .separator(),
            item("拡大", #selector(zoomIn), "+", target: self),
            item("縮小", #selector(zoomOut), "-", target: self),
            item("実際のサイズ", #selector(zoomReset), "0", target: self),
            .separator(),
            item("前のページ", #selector(goBack), "[", target: self),
            item("次のページ", #selector(goForward), "]", target: self),
        ])
        let win = add("ウインドウ", [
            item("しまう", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("閉じる", #selector(NSWindow.performClose(_:)), "w"),
            .separator(),
            item(appName, #selector(showMain), "0", [.command, .option], target: self),
        ])
        NSApp.mainMenu = main
        NSApp.windowsMenu = win
    }

    // MARK: 自動更新（⌘Q なしで入れ替え。使っている最中・保存中は待つ）
    func checkUpdate() {
        guard running == nil, queue.isEmpty else { return }
        guard let u = URL(string: "\(releaseBase)/latest.json?t=\(Int(Date().timeIntervalSince1970))") else { return }
        URLSession.shared.dataTask(with: u) { [weak self] d, _, _ in
            guard let self = self, let d = d,
                  let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
                  let v = j["version"] as? String, v.compare(self.runningVersion, options: .numeric) == .orderedDescending else { return }
            DispatchQueue.main.async { self.installUpdate(v) }
        }.resume()
    }
    func installUpdate(_ v: String) {
        guard running == nil, queue.isEmpty, !NSApp.isActive else { return }
        let fm = FileManager.default
        let dir = supportDir.appendingPathComponent("update")
        try? fm.removeItem(at: dir)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        guard let zipURL = URL(string: "\(releaseBase)/MAX-Downloader.zip") else { return }
        URLSession.shared.downloadTask(with: zipURL) { [weak self] tmp, resp, _ in
            guard let self = self, let tmp = tmp, (resp as? HTTPURLResponse)?.statusCode == 200 else { return }
            let zip = dir.appendingPathComponent("a.zip")
            try? fm.moveItem(at: tmp, to: zip)
            let x = Process(); x.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
            x.arguments = ["-x", "-k", zip.path, dir.path]
            guard (try? x.run()) != nil else { return }
            x.waitUntilExit()
            let newApp = dir.appendingPathComponent("MAX Downloader.app")
            guard x.terminationStatus == 0, fm.fileExists(atPath: newApp.appendingPathComponent("Contents/MacOS/MAXDownloader").path) else {
                log("更新の展開に失敗"); try? fm.removeItem(at: dir); return
            }
            DispatchQueue.main.async {
                guard self.running == nil, self.queue.isEmpty, !NSApp.isActive else { try? fm.removeItem(at: dir); return }
                let cur = Bundle.main.bundleURL
                let old = dir.appendingPathComponent("old.app")
                do {
                    try fm.moveItem(at: cur, to: old)
                    try fm.moveItem(at: newApp, to: cur)
                } catch {
                    log("入れ替えに失敗: \(error)")
                    if !fm.fileExists(atPath: cur.path) { try? fm.moveItem(at: old, to: cur) }
                    return
                }
                log("新しい版 \(v) に入れ替え")
                let visible = self.window.isVisible && !self.window.isMiniaturized
                let path = cur.path.replacingOccurrences(of: "'", with: "'\\''")
                let t = Process()
                t.executableURL = URL(fileURLWithPath: "/bin/sh")
                t.arguments = ["-c", "sleep 1; xattr -dr com.apple.quarantine '\(path)' 2>/dev/null; rm -rf '\(dir.path)'; " + (visible ? "/usr/bin/open -g '\(path)'" : "true")]
                try? t.run()
                NSApp.terminate(nil)
            }
        }.resume()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
