// X-FILE 元ファイル（Mac）
// ・Google Takeout（YouTube）で書き出した ZIP（またはその展開したフォルダ）から、アップロード前の元ファイルを取り出す
// ・取り出した元ファイルは、この Mac の中だけに置く（外部へ送らない・再圧縮しない）
// ・X-FILE の動画の「ダウンロード」を押したとき、YouTube の動画 ID が合うものは、ここから元ファイルが出る
import Cocoa
import Network
import ServiceManagement

let appName = "X-FILE 元ファイル"
let home = FileManager.default.homeDirectoryForCurrentUser
let supportDir: URL = {
    if let p = ProcessInfo.processInfo.environment["XFILE_SUPPORT"], !p.isEmpty { return URL(fileURLWithPath: p) }
    return home.appendingPathComponent("Library/Application Support/X-FILE Originals")
}()
let filesDir = supportDir.appendingPathComponent("files")
let stagedDir = supportDir.appendingPathComponent("staged")
let indexURL = supportDir.appendingPathComponent("index.json")
let metaURL = supportDir.appendingPathComponent("meta.json")
let logURL = home.appendingPathComponent("Library/Logs/X-FILE Originals.log")
let releaseBase = "https://github.com/arumonwizard-star/apps/releases/download/x-file-originals"
let serverPort: UInt16 = 47831
let allowedOrigins = ["https://x-file.xfile-drive.workers.dev", "http://localhost:8787", "http://127.0.0.1:8787"]
let videoExts: Set<String> = ["mp4", "mov", "m4v", "mkv", "avi", "webm", "mpg", "mpeg", "mts", "m2ts", "3gp", "wmv", "flv", "mxf", "ogv", "vob", "ts"]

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

func fileSize(_ u: URL, _ d: Int64 = 0) -> Int64 {
    if let a = try? FileManager.default.attributesOfItem(atPath: u.path), let n = a[.size] as? NSNumber { return n.int64Value }
    return d
}

// MARK: 記録（どの動画 ID の元ファイルが入っているか）
struct Entry: Codable { var file: String; var title: String; var size: Int64 }
final class Store {
    static let shared = Store()
    let lock = NSLock()
    var index: [String: Entry] = [:]       // 動画 ID → 元ファイル
    var meta: [String: [String]] = [:]     // 動画 ID → タイトル（Takeout の一覧にあったもの）
    init() {
        try? FileManager.default.createDirectory(at: filesDir, withIntermediateDirectories: true)
        try? FileManager.default.createDirectory(at: stagedDir, withIntermediateDirectories: true)
        if let d = try? Data(contentsOf: indexURL), let v = try? JSONDecoder().decode([String: Entry].self, from: d) { index = v }
        if let d = try? Data(contentsOf: metaURL), let v = try? JSONDecoder().decode([String: [String]].self, from: d) { meta = v }
    }
    func save() {
        lock.lock(); defer { lock.unlock() }
        if let d = try? JSONEncoder().encode(index) { try? d.write(to: indexURL, options: .atomic) }
        if let d = try? JSONEncoder().encode(meta) { try? d.write(to: metaURL, options: .atomic) }
    }
    func entry(_ id: String) -> Entry? { lock.lock(); defer { lock.unlock() }; return index[id] }
    func have(_ ids: [String]) -> [String] { lock.lock(); defer { lock.unlock() }; return ids.filter { index[$0] != nil } }
    var count: Int { lock.lock(); defer { lock.unlock() }; return index.count }
    var stagedCount: Int { ((try? FileManager.default.contentsOfDirectory(atPath: stagedDir.path)) ?? []).filter { !$0.hasPrefix(".") }.count }
}

// MARK: CSV
func parseCSV(_ text: String) -> [[String]] {
    var rows: [[String]] = [], row: [String] = [], cell = "", q = false
    let chars = Array(text.unicodeScalars)
    var i = 0
    while i < chars.count {
        let c = chars[i]
        if q {
            if c == "\"" { if i + 1 < chars.count, chars[i + 1] == "\"" { cell.unicodeScalars.append(c); i += 1 } else { q = false } }
            else { cell.unicodeScalars.append(c) }
        } else if c == "\"" { q = true }
        else if c == "," { row.append(cell); cell = "" }
        else if c == "\n" || c == "\r" {
            if c == "\r", i + 1 < chars.count, chars[i + 1] == "\n" { i += 1 }
            row.append(cell); cell = ""
            if !(row.count == 1 && row[0].isEmpty) { rows.append(row) }
            row = []
        } else { cell.unicodeScalars.append(c) }
        i += 1
    }
    if !cell.isEmpty || !row.isEmpty { row.append(cell); rows.append(row) }
    return rows
}

// タイトルの比較用（全角半角・大文字小文字・記号・空白の違いを無視）
func key(_ s: String) -> String {
    let n = s.precomposedStringWithCompatibilityMapping.lowercased()
    return String(n.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) })
}

// MARK: 取り込み
final class Importer {
    // CSV から 動画 ID とタイトルを読む
    static func readCSV(_ url: URL) -> Int {
        guard var text = try? String(contentsOf: url, encoding: .utf8) else { return 0 }
        if text.hasPrefix("\u{FEFF}") { text.removeFirst() }
        let rows = parseCSV(text)
        guard let head = rows.first else { return 0 }
        let low = head.map { $0.lowercased() }
        guard let idCol = low.firstIndex(where: { $0.contains("id") && ($0.contains("video") || $0.contains("動画")) }) else { return 0 }
        let titleCols = low.enumerated().filter { $0.element.contains("title") || $0.element.contains("タイトル") }.map { $0.offset }
        guard !titleCols.isEmpty else { return 0 }
        var n = 0
        let st = Store.shared
        st.lock.lock()
        for r in rows.dropFirst() where idCol < r.count {
            let id = r[idCol].trimmingCharacters(in: .whitespaces)
            guard id.count >= 8, id.range(of: "^[A-Za-z0-9_-]+$", options: .regularExpression) != nil else { continue }
            var ts = st.meta[id] ?? []
            for c in titleCols where c < r.count { let t = r[c].trimmingCharacters(in: .whitespacesAndNewlines); if !t.isEmpty && !ts.contains(t) { ts.append(t) } }
            st.meta[id] = ts; n += 1
        }
        st.lock.unlock()
        return n
    }

    // フォルダの中の CSV と動画を拾う（move: 展開した作業用の置き場なら動かす／ふつうのフォルダなら複製）
    static func scan(_ dir: URL, move: Bool, say: (String) -> Void) {
        let fm = FileManager.default
        guard let en = fm.enumerator(at: dir, includingPropertiesForKeys: [.isRegularFileKey], options: [.skipsHiddenFiles]) else { return }
        var csvs: [URL] = [], vids: [URL] = []
        for case let u as URL in en {
            guard (try? u.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true else { continue }
            let ext = u.pathExtension.lowercased()
            if ext == "csv" { csvs.append(u) } else if videoExts.contains(ext) { vids.append(u) }
        }
        var rows = 0
        for c in csvs { rows += readCSV(c) }
        if rows > 0 { say("一覧を読みました（\(rows)件）") }
        for v in vids {
            var dst = stagedDir.appendingPathComponent(v.lastPathComponent)
            var k = 1
            while fm.fileExists(atPath: dst.path) {
                let stem = v.deletingPathExtension().lastPathComponent
                dst = stagedDir.appendingPathComponent("\(stem)__\(k).\(v.pathExtension)"); k += 1
            }
            do { if move { try fm.moveItem(at: v, to: dst) } else { try fm.copyItem(at: v, to: dst) } }
            catch { log("動画を置けませんでした: \(v.lastPathComponent) \(error)") }
        }
        if !vids.isEmpty { say("動画 \(vids.count)本を見つけました") }
    }

    // ZIP を作業用の場所に展開（bsdtar。再圧縮はしない。CSV と動画だけ取り出す）
    static func extractZip(_ zip: URL, to work: URL) -> Bool {
        var args = ["-xf", zip.path, "-C", work.path]
        args += ["--include", "*.csv"]
        for e in videoExts.sorted() { args += ["--include", "*.\(e)", "--include", "*.\(e.uppercased())"] }
        let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/tar"); p.arguments = args
        let err = Pipe(); p.standardError = err; p.standardOutput = FileHandle.nullDevice
        p.environment = ["LC_ALL": "en_US.UTF-8", "LANG": "en_US.UTF-8", "PATH": "/usr/bin:/bin"]
        do { try p.run() } catch { log("tar を起動できません: \(error)"); return false }
        let eh = err.fileHandleForReading
        let data = eh.readDataToEndOfFile()
        p.waitUntilExit()
        if p.terminationStatus != 0 { log("ZIP の展開に失敗: \(zip.lastPathComponent) \(String(data: data, encoding: .utf8) ?? "")"); return false }
        return true
    }

    // 作業用の場所にある動画を、動画 ID に対応づけて保存（ID は Takeout の一覧と照らす）
    static func reconcile(say: (String) -> Void) {
        let fm = FileManager.default
        let st = Store.shared
        st.lock.lock()
        var byKey: [String: [String]] = [:]
        for (id, ts) in st.meta { for t in ts { byKey[key(t), default: []].append(id) } }
        let keys = Array(byKey.keys)
        st.lock.unlock()
        let names = ((try? fm.contentsOfDirectory(atPath: stagedDir.path)) ?? []).filter { !$0.hasPrefix(".") }.sorted()
        var done = 0
        for name in names {
            let src = stagedDir.appendingPathComponent(name)
            let ext = src.pathExtension
            var stem = src.deletingPathExtension().lastPathComponent
            if let r = stem.range(of: "__\\d+$", options: .regularExpression) { stem.removeSubrange(r) }
            var k = key(stem)
            var cands = byKey[k] ?? []
            if cands.isEmpty, let r = stem.range(of: "\\s*\\(\\d+\\)$", options: .regularExpression) { k = key(String(stem[..<r.lowerBound])); cands = byKey[k] ?? [] }
            if cands.isEmpty, k.count >= 12 {
                // 長いタイトルは書き出しのとき短くされることがあるので、先頭が同じものを探す
                let hit = keys.filter { $0.hasPrefix(k) || (k.hasPrefix($0) && $0.count >= 12) }
                if hit.count >= 1 { cands = hit.flatMap { byKey[$0] ?? [] } }
            }
            st.lock.lock()
            let id = cands.first(where: { st.index[$0] == nil })
            st.lock.unlock()
            guard let vid = id else { continue }
            let dst = filesDir.appendingPathComponent("\(vid).\(ext)")
            do {
                if fm.fileExists(atPath: dst.path) { try fm.removeItem(at: dst) }
                try fm.moveItem(at: src, to: dst)
                let size = fileSize(dst)
                st.lock.lock()
                st.index[vid] = Entry(file: "\(vid).\(ext)", title: st.meta[vid]?.first ?? stem, size: size)
                st.lock.unlock()
                done += 1
            } catch { log("保存できませんでした: \(name) \(error)") }
        }
        st.save()
        say("元ファイル \(done)本を取り込みました")
    }

    static func importAll(_ urls: [URL], say: @escaping (String) -> Void) {
        let fm = FileManager.default
        for u in urls {
            var isDir: ObjCBool = false
            guard fm.fileExists(atPath: u.path, isDirectory: &isDir) else { continue }
            say("読み込み中：\(u.lastPathComponent)")
            if isDir.boolValue { scan(u, move: false, say: say) }
            else if u.pathExtension.lowercased() == "zip" {
                let work = supportDir.appendingPathComponent("work-\(Int(Date().timeIntervalSince1970))")
                try? fm.createDirectory(at: work, withIntermediateDirectories: true)
                if extractZip(u, to: work) { scan(work, move: true, say: say) } else { say("開けませんでした：\(u.lastPathComponent)") }
                try? fm.removeItem(at: work)
            } else { say("ZIP かフォルダを選んでください") }
        }
        reconcile(say: say)
        Store.shared.save()
    }
}

// MARK: X-FILE からの問い合わせに答える（この Mac の中だけ。127.0.0.1）
final class Server {
    let q = DispatchQueue(label: "server")
    var listener: NWListener?
    func start() {
        let params = NWParameters.tcp
        params.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: serverPort)!)
        guard let l = try? NWListener(using: params) else { log("サーバーを開始できません"); return }
        l.newConnectionHandler = { [weak self] c in self?.handle(c) }
        l.stateUpdateHandler = { s in if case .failed(let e) = s { log("サーバーの失敗: \(e)") } }
        l.start(queue: q)
        listener = l
    }
    func handle(_ c: NWConnection) {
        c.start(queue: q)
        c.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, _, err in
            guard let self = self, let data = data, err == nil, let req = String(data: data, encoding: .utf8) else { c.cancel(); return }
            self.respond(c, req)
        }
    }
    func headers(_ req: String) -> [String: String] {
        var h: [String: String] = [:]
        for line in req.components(separatedBy: "\r\n").dropFirst() {
            guard let r = line.range(of: ":") else { continue }
            h[line[..<r.lowerBound].lowercased()] = line[r.upperBound...].trimmingCharacters(in: .whitespaces)
        }
        return h
    }
    func send(_ c: NWConnection, status: String, _ hs: [String: String], body: Data = Data()) {
        var s = "HTTP/1.1 \(status)\r\nConnection: close\r\n"
        for (k, v) in hs { s += "\(k): \(v)\r\n" }
        s += "\r\n"
        var d = s.data(using: .utf8)!; d.append(body)
        c.send(content: d, completion: .contentProcessed { _ in c.cancel() })
    }
    func respond(_ c: NWConnection, _ req: String) {
        let first = req.components(separatedBy: "\r\n").first ?? ""
        let parts = first.split(separator: " ")
        guard parts.count >= 2 else { c.cancel(); return }
        let method = String(parts[0]), target = String(parts[1])
        let h = headers(req)
        let origin = h["origin"] ?? ""
        var cors: [String: String] = ["Vary": "Origin", "Access-Control-Allow-Private-Network": "true"]
        if allowedOrigins.contains(origin) {
            cors["Access-Control-Allow-Origin"] = origin
            cors["Access-Control-Allow-Methods"] = "GET, OPTIONS"
            cors["Access-Control-Allow-Headers"] = "*"
        }
        if method == "OPTIONS" { send(c, status: "204 No Content", cors); return }
        let comps = URLComponents(string: "http://x" + target)
        let path = comps?.path ?? target
        if path == "/ping" {
            var o = cors; o["Content-Type"] = "application/json"
            send(c, status: "200 OK", o, body: "{\"ok\":true,\"count\":\(Store.shared.count)}".data(using: .utf8)!); return
        }
        if path == "/have" {
            guard allowedOrigins.contains(origin) else { send(c, status: "403 Forbidden", cors); return }
            let ids = (comps?.queryItems?.first(where: { $0.name == "ids" })?.value ?? "").split(separator: ",").map(String.init)
            let found = Store.shared.have(ids)
            var o = cors; o["Content-Type"] = "application/json"
            let j = (try? JSONSerialization.data(withJSONObject: found)) ?? "[]".data(using: .utf8)!
            send(c, status: "200 OK", o, body: j); return
        }
        if path.hasPrefix("/orig/") {
            // 画面からの移動（X-FILE のページから）のときだけ渡す
            let ref = h["referer"] ?? ""
            guard allowedOrigins.contains(where: { ref.hasPrefix($0) }) || allowedOrigins.contains(origin) else { send(c, status: "403 Forbidden", cors); return }
            let id = String(path.dropFirst("/orig/".count))
            guard let e = Store.shared.entry(id) else { send(c, status: "404 Not Found", cors); return }
            let url = filesDir.appendingPathComponent(e.file)
            guard let fh = try? FileHandle(forReadingFrom: url) else { send(c, status: "404 Not Found", cors); return }
            let total = fileSize(url, e.size)
            var start: Int64 = 0, end: Int64 = total - 1, status = "200 OK"
            if let r = h["range"], r.hasPrefix("bytes=") {
                let p = r.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
                if let a = p.first, let s = Int64(a) { start = s }
                if p.count > 1, let b = Int64(p[1]) { end = min(b, total - 1) }
                if start <= end, start < total { status = "206 Partial Content" } else { start = 0; end = total - 1 }
            }
            let ext = url.pathExtension.lowercased()
            let mime = ["mp4": "video/mp4", "m4v": "video/mp4", "mov": "video/quicktime", "webm": "video/webm", "mkv": "video/x-matroska"][ext] ?? "application/octet-stream"
            let nm = (e.title.isEmpty ? id : e.title).replacingOccurrences(of: "/", with: "／").replacingOccurrences(of: ":", with: "：") + "." + ext
            let enc = nm.addingPercentEncoding(withAllowedCharacters: CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")) ?? "video"
            var o = cors
            o["Content-Type"] = mime; o["Accept-Ranges"] = "bytes"
            o["Content-Length"] = String(end - start + 1)
            o["Content-Disposition"] = "attachment; filename*=UTF-8''\(enc)"
            if status.hasPrefix("206") { o["Content-Range"] = "bytes \(start)-\(end)/\(total)" }
            if method == "HEAD" { send(c, status: status, o); try? fh.close(); return }
            var s = "HTTP/1.1 \(status)\r\nConnection: close\r\n"
            for (k, v) in o { s += "\(k): \(v)\r\n" }
            s += "\r\n"
            c.send(content: s.data(using: .utf8)!, completion: .contentProcessed { [weak self] err in
                if err != nil { c.cancel(); try? fh.close(); return }
                try? fh.seek(toOffset: UInt64(start))
                self?.stream(c, fh, remaining: end - start + 1)
            })
            return
        }
        send(c, status: "404 Not Found", cors)
    }
    func stream(_ c: NWConnection, _ fh: FileHandle, remaining: Int64) {
        guard remaining > 0 else { try? fh.close(); c.cancel(); return }
        let d = fh.readData(ofLength: Int(min(remaining, 1 << 20)))
        if d.isEmpty { try? fh.close(); c.cancel(); return }
        c.send(content: d, completion: .contentProcessed { [weak self] err in
            if err != nil { try? fh.close(); c.cancel(); return }
            self?.stream(c, fh, remaining: remaining - Int64(d.count))
        })
    }
}

// MARK: 画面
final class DropView: NSView {
    var onDrop: (([URL]) -> Void)?
    var label = NSTextField(labelWithString: "Takeout の ZIP かフォルダをここへ")
    override init(frame: NSRect) {
        super.init(frame: frame)
        registerForDraggedTypes([.fileURL])
        wantsLayer = true
        layer?.cornerRadius = 14
        layer?.borderWidth = 2
        layer?.borderColor = NSColor.tertiaryLabelColor.cgColor
        label.alignment = .center
        label.font = .systemFont(ofSize: 15)
        label.textColor = .secondaryLabelColor
        label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        NSLayoutConstraint.activate([label.centerXAnchor.constraint(equalTo: centerXAnchor), label.centerYAnchor.constraint(equalTo: centerYAnchor)])
    }
    required init?(coder: NSCoder) { fatalError() }
    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { layer?.borderColor = NSColor.controlAccentColor.cgColor; return .copy }
    override func draggingExited(_ s: NSDraggingInfo?) { layer?.borderColor = NSColor.tertiaryLabelColor.cgColor }
    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
        layer?.borderColor = NSColor.tertiaryLabelColor.cgColor
        let urls = (s.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]) ?? []
        if urls.isEmpty { return false }
        onDrop?(urls); return true
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    var window: NSWindow!
    let status = NSTextField(labelWithString: "")
    let logView = NSTextView()
    let bar = NSProgressIndicator()
    let server = Server()
    var busy = false
    let runningVersion = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "0"

    func applicationDidFinishLaunching(_ n: Notification) {
        try? FileManager.default.createDirectory(at: supportDir, withIntermediateDirectories: true)
        server.start()
        buildMenu()
        buildWindow()
        refreshStatus()
        if #available(macOS 13.0, *) { if SMAppService.mainApp.status != .enabled { try? SMAppService.mainApp.register() } }
        let ev = NSAppleEventManager.shared().currentAppleEvent
        let atLogin = ev?.eventID == AEEventID(kAEOpenApplication) && ev?.paramDescriptor(forKeyword: AEKeyword(keyAEPropData))?.enumCodeValue == AEKeyword(keyAELaunchedAsLogInItem)
        if !atLogin { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
        Timer.scheduledTimer(withTimeInterval: 600, repeats: true) { [weak self] _ in self?.checkUpdate() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 60) { [weak self] in self?.checkUpdate() }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows f: Bool) -> Bool { window.makeKeyAndOrderFront(nil); return true }
    func application(_ app: NSApplication, open urls: [URL]) { start(urls) }

    func buildWindow() {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 480, height: 400), styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
        window.title = appName
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        let drop = DropView(frame: .zero)
        drop.onDrop = { [weak self] urls in self?.start(urls) }
        drop.translatesAutoresizingMaskIntoConstraints = false
        let pick = NSButton(title: "選ぶ", target: self, action: #selector(choose))
        pick.bezelStyle = .rounded
        status.font = .systemFont(ofSize: 13)
        status.textColor = .labelColor
        bar.isIndeterminate = true; bar.style = .bar; bar.isHidden = true
        logView.isEditable = false; logView.font = .systemFont(ofSize: 12); logView.textColor = .secondaryLabelColor
        logView.backgroundColor = .clear
        let scroll = NSScrollView(); scroll.documentView = logView; scroll.hasVerticalScroller = true; scroll.drawsBackground = false
        let stack = NSStackView(views: [drop, pick, status, bar, scroll])
        stack.orientation = .vertical; stack.alignment = .centerX; stack.spacing = 12
        stack.edgeInsets = NSEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
        stack.translatesAutoresizingMaskIntoConstraints = false
        let cv = window.contentView!
        cv.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: cv.leadingAnchor), stack.trailingAnchor.constraint(equalTo: cv.trailingAnchor),
            stack.topAnchor.constraint(equalTo: cv.topAnchor), stack.bottomAnchor.constraint(equalTo: cv.bottomAnchor),
            drop.heightAnchor.constraint(equalToConstant: 130), drop.leadingAnchor.constraint(equalTo: stack.leadingAnchor, constant: 20), drop.trailingAnchor.constraint(equalTo: stack.trailingAnchor, constant: -20),
            bar.leadingAnchor.constraint(equalTo: stack.leadingAnchor, constant: 20), bar.trailingAnchor.constraint(equalTo: stack.trailingAnchor, constant: -20),
            scroll.leadingAnchor.constraint(equalTo: stack.leadingAnchor, constant: 20), scroll.trailingAnchor.constraint(equalTo: stack.trailingAnchor, constant: -20), scroll.heightAnchor.constraint(greaterThanOrEqualToConstant: 120),
        ])
    }
    func buildMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem(); main.addItem(appItem)
        let m = NSMenu()
        m.addItem(NSMenuItem(title: "\(appName)を非表示", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"))
        m.addItem(NSMenuItem(title: "\(appName)を終了", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        appItem.submenu = m
        NSApp.mainMenu = main
    }
    func refreshStatus() {
        let st = Store.shared
        status.stringValue = "元ファイル \(st.count)本" + (st.stagedCount > 0 ? "　対応待ち \(st.stagedCount)本" : "")
    }
    func add(_ s: String) {
        DispatchQueue.main.async {
            self.logView.textStorage?.append(NSAttributedString(string: s + "\n", attributes: [.font: NSFont.systemFont(ofSize: 12), .foregroundColor: NSColor.secondaryLabelColor]))
            self.logView.scrollToEndOfDocument(nil)
            self.refreshStatus()
        }
    }
    @objc func choose() {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = true; p.canChooseDirectories = true; p.canChooseFiles = true
        p.prompt = "取り込む"
        p.beginSheetModal(for: window) { [weak self] r in if r == .OK { self?.start(p.urls) } }
    }
    func start(_ urls: [URL]) {
        guard !busy else { add("取り込み中です"); return }
        busy = true; bar.isHidden = false; bar.startAnimation(nil)
        DispatchQueue.global(qos: .userInitiated).async {
            Importer.importAll(urls) { [weak self] s in log(s); self?.add(s) }
            DispatchQueue.main.async { self.busy = false; self.bar.stopAnimation(nil); self.bar.isHidden = true; self.refreshStatus() }
        }
    }

    // MARK: 自動更新（⌘Q なしで入れ替え。取り込み中・使っている最中は待つ）
    func checkUpdate() {
        guard !busy, let u = URL(string: "\(releaseBase)/latest.json?t=\(Int(Date().timeIntervalSince1970))") else { return }
        URLSession.shared.dataTask(with: u) { [weak self] d, _, _ in
            guard let self = self, let d = d,
                  let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
                  let v = j["version"] as? String, v.compare(self.runningVersion, options: .numeric) == .orderedDescending else { return }
            DispatchQueue.main.async { self.installUpdate(v) }
        }.resume()
    }
    func installUpdate(_ v: String) {
        guard !busy, !NSApp.isActive else { return }
        let fm = FileManager.default
        let dir = supportDir.appendingPathComponent("update")
        try? fm.removeItem(at: dir)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        guard let zipURL = URL(string: "\(releaseBase)/X-FILE-Originals.zip") else { return }
        URLSession.shared.downloadTask(with: zipURL) { [weak self] tmp, resp, _ in
            guard let self = self, let tmp = tmp, (resp as? HTTPURLResponse)?.statusCode == 200 else { return }
            let zip = dir.appendingPathComponent("a.zip")
            try? fm.moveItem(at: tmp, to: zip)
            let x = Process(); x.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
            x.arguments = ["-x", "-k", zip.path, dir.path]
            guard (try? x.run()) != nil else { return }
            x.waitUntilExit()
            let newApp = dir.appendingPathComponent("X-FILE 元ファイル.app")
            guard x.terminationStatus == 0, fm.fileExists(atPath: newApp.appendingPathComponent("Contents/MacOS/XFileOriginals").path) else {
                log("更新の展開に失敗"); try? fm.removeItem(at: dir); return
            }
            DispatchQueue.main.async {
                guard !self.busy, !NSApp.isActive else { try? fm.removeItem(at: dir); return }
                let cur = Bundle.main.bundleURL
                let old = dir.appendingPathComponent("old.app")
                do { try fm.moveItem(at: cur, to: old); try fm.moveItem(at: newApp, to: cur) }
                catch {
                    log("入れ替えに失敗: \(error)")
                    if !fm.fileExists(atPath: cur.path) { try? fm.moveItem(at: old, to: cur) }
                    return
                }
                log("新しい版 \(v) に入れ替え")
                let path = cur.path.replacingOccurrences(of: "'", with: "'\\''")
                let t = Process(); t.executableURL = URL(fileURLWithPath: "/bin/sh")
                t.arguments = ["-c", "sleep 1; xattr -dr com.apple.quarantine '\(path)' 2>/dev/null; rm -rf '\(dir.path)'; /usr/bin/open -g '\(path)'"]
                try? t.run()
                NSApp.terminate(nil)
            }
        }.resume()
    }
}

// 確認用（Actions で使う）：--import <ZIP かフォルダ>…  /  --server-only
let argv = CommandLine.arguments
if let i = argv.firstIndex(of: "--import") {
    let urls = argv[(i + 1)...].map { URL(fileURLWithPath: $0) }
    Importer.importAll(urls) { print($0) }
    let st = Store.shared
    print("COUNT \(st.count) STAGED \(st.stagedCount)")
    exit(0)
}
if argv.contains("--server-only") {
    let s = Server(); s.start()
    RunLoop.main.run()
}
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
