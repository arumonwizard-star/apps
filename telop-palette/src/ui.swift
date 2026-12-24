import Cocoa
import Carbon.HIToolbox

let appName = "テロップパレット"
let appVersion: String = {
    let u = Bundle.main.bundleURL.appendingPathComponent("Contents/Resources/version")
    return ((try? String(contentsOf: u, encoding: .utf8)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
}()

/// 最初のクリックから反応させる
final class ClickButton: NSButton { override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true } }
final class ClickTable: NSTableView { override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true } }
final class ClickSegment: NSSegmentedControl { override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true } }
final class Palette: NSPanel { override var canBecomeKey: Bool { true } }

struct Telop { let row: Int; let text: String }

final class Controller: NSObject, NSApplicationDelegate, NSWindowDelegate, NSTableViewDataSource, NSTableViewDelegate, NSSearchFieldDelegate {
    let store = Store()
    let work = DispatchQueue(label: "work")
    var busy = false
    var presets: [Preset] = []
    var telops: [Telop] = []
    var words: [(String, Int)] = []
    var shownWords: [(String, Int)] = []
    var shownClips: [Int] = []

    var panel: Palette!
    let tabs = ClickSegment(labels: ["ペースト", "単語"], trackingMode: .selectOne, target: nil, action: nil)
    let pasteView = NSView(), wordView = NSView()
    let clipTable = ClickTable(), wordTable = ClickTable(), presetTable = ClickTable()
    let clipSearch = NSSearchField(), wordSearch = NSSearchField()
    let status = NSTextField(labelWithString: "")
    let spinner = NSProgressIndicator()
    var deleteButton: NSButton!
    var deleteArmed = false
    var importButton: NSButton!
    var importArmed = false
    var permissionButton: NSButton!
    var coreDate = Controller.coreModified()

    static func coreModified() -> Date? {
        let p = Bundle.main.bundlePath + "/Contents/Resources/core.dylib"
        return (try? FileManager.default.attributesOfItem(atPath: p))?[.modificationDate] as? Date
    }

    // MARK: 画面
    func button(_ title: String, _ action: Selector) -> NSButton {
        let b = ClickButton(title: title, target: self, action: action)
        b.bezelStyle = .rounded
        b.refusesFirstResponder = true
        return b
    }
    func scroll(_ table: NSTableView, height: CGFloat) -> NSScrollView {
        let c = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("c"))
        c.resizingMask = .autoresizingMask
        table.addTableColumn(c)
        table.headerView = nil
        table.rowHeight = height
        table.columnAutoresizingStyle = .uniformColumnAutoresizingStyle
        table.dataSource = self; table.delegate = self
        table.target = self
        table.refusesFirstResponder = true
        let s = NSScrollView()
        s.documentView = table
        s.hasVerticalScroller = true
        s.borderType = .noBorder
        return s
    }
    func stack(_ v: NSView, _ views: [NSView]) {
        let s = NSStackView(views: views)
        s.orientation = .vertical; s.spacing = 8; s.alignment = .leading
        s.translatesAutoresizingMaskIntoConstraints = false
        v.addSubview(s)
        NSLayoutConstraint.activate([s.topAnchor.constraint(equalTo: v.topAnchor), s.bottomAnchor.constraint(equalTo: v.bottomAnchor),
                                     s.leadingAnchor.constraint(equalTo: v.leadingAnchor), s.trailingAnchor.constraint(equalTo: v.trailingAnchor)])
        for x in views { x.widthAnchor.constraint(equalTo: s.widthAnchor).isActive = true }
    }
    func row(_ views: [NSView]) -> NSStackView {
        let s = NSStackView(views: views + [NSView()])
        s.orientation = .horizontal; s.spacing = 6
        return s
    }

    func build() {
        panel = Palette(contentRect: NSRect(x: 0, y: 0, width: 420, height: 520),
                        styleMask: [.titled, .closable, .resizable, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.title = appName
        panel.appearance = NSAppearance(named: .darkAqua)
        panel.level = .floating
        panel.isFloatingPanel = true
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = true
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.minSize = NSSize(width: 380, height: 360)
        panel.delegate = self

        tabs.target = self; tabs.action = #selector(changeTab)
        tabs.selectedSegment = 0

        deleteButton = button("削除", #selector(deleteClip))
        importButton = button("取込", #selector(importTimeline))
        clipTable.action = #selector(pasteClicked)
        clipTable.registerForDraggedTypes([.string])
        clipSearch.delegate = self; clipSearch.placeholderString = "検索"
        stack(pasteView, [row([importButton, button("追加", #selector(addSelection)), deleteButton]),
                          clipSearch, scroll(clipTable, height: 28)])

        wordSearch.delegate = self; wordSearch.placeholderString = "単語"
        wordTable.action = #selector(wordClicked)
        presetTable.action = #selector(presetClicked)
        let left = scroll(wordTable, height: 28), right = scroll(presetTable, height: 40)
        // 黒いプリセットの見本も見えるように、一覧の地を明るくする
        presetTable.backgroundColor = NSColor(white: 0.5, alpha: 1)
        let both = NSStackView(views: [left, right])
        both.orientation = .horizontal; both.distribution = .fillEqually; both.spacing = 8
        stack(wordView, [row([button("読込", #selector(readTelops)), button("一括適用", #selector(applyAll)), button("解除", #selector(removeRule))]),
                         wordSearch, both])
        wordView.isHidden = true

        permissionButton = button("アクセシビリティ設定", #selector(openPermission))
        spinner.style = .spinning; spinner.controlSize = .small; spinner.isDisplayedWhenStopped = false
        status.textColor = .secondaryLabelColor; status.lineBreakMode = .byTruncatingTail
        status.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        let ver = NSTextField(labelWithString: appVersion); ver.textColor = .tertiaryLabelColor; ver.font = .systemFont(ofSize: 10)
        let foot = NSStackView(views: [spinner, status, NSView(), permissionButton, ver])
        foot.orientation = .horizontal

        let c = panel.contentView!
        for v in [tabs, pasteView, wordView, foot] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = false; c.addSubview(v) }
        NSLayoutConstraint.activate([
            tabs.topAnchor.constraint(equalTo: c.topAnchor, constant: 10), tabs.centerXAnchor.constraint(equalTo: c.centerXAnchor),
            foot.bottomAnchor.constraint(equalTo: c.bottomAnchor, constant: -8),
            foot.leadingAnchor.constraint(equalTo: c.leadingAnchor, constant: 10), foot.trailingAnchor.constraint(equalTo: c.trailingAnchor, constant: -10),
        ])
        for v in [pasteView, wordView] {
            NSLayoutConstraint.activate([
                v.topAnchor.constraint(equalTo: tabs.bottomAnchor, constant: 10), v.bottomAnchor.constraint(equalTo: foot.topAnchor, constant: -8),
                v.leadingAnchor.constraint(equalTo: c.leadingAnchor, constant: 10), v.trailingAnchor.constraint(equalTo: c.trailingAnchor, constant: -10),
            ])
        }
        panel.setContentSize(NSSize(width: 420, height: 520))
        panel.center()
        panel.setFrameAutosaveName("palette")
    }

    func menus() {
        let main = NSMenu()
        let a = NSMenuItem(); main.addItem(a)
        let am = NSMenu(); a.submenu = am
        am.addItem(withTitle: "終了", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let e = NSMenuItem(); main.addItem(e)
        let em = NSMenu(title: "編集"); e.submenu = em
        em.addItem(withTitle: "取り消し", action: Selector(("undo:")), keyEquivalent: "z")
        em.addItem(withTitle: "カット", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        em.addItem(withTitle: "コピー", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        em.addItem(withTitle: "ペースト", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        em.addItem(withTitle: "すべてを選択", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        NSApp.mainMenu = main
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        menus(); build(); hotkeys()
        presets = Store.presets()
        reload()
        panel.makeKeyAndOrderFront(nil)
        log("起動 版\(appVersion) プリセット\(presets.count) 保存\(store.clips.count) 許可\(AXIsProcessTrusted())")
        if !AXIsProcessTrusted() {
            _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary)
        }
        permissionButton.isHidden = AXIsProcessTrusted()
        Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { [weak self] _ in self?.tick() }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool { panel.makeKeyAndOrderFront(nil); return true }

    func tick() {
        permissionButton.isHidden = AXIsProcessTrusted()
        // 中身が新しくなったら、手が空いているときに開き直す
        if !busy, let now = Controller.coreModified(), let old = coreDate, now != old, Date().timeIntervalSince(now) > 2 {
            coreDate = now
            let c = NSWorkspace.OpenConfiguration(); c.createsNewApplicationInstance = true; c.activates = false
            NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: c) { _, err in
                if err == nil { DispatchQueue.main.async { NSApp.terminate(nil) } }
            }
        }
    }

    // MARK: 中央・端への吸い付き
    func windowDidMove(_ notification: Notification) {
        guard NSEvent.pressedMouseButtons != 0, let s = panel.screen?.visibleFrame else { return }
        var f = panel.frame
        let near: CGFloat = 14
        for x in [s.midX - f.width / 2, s.minX, s.maxX - f.width] where abs(f.minX - x) < near { f.origin.x = x }
        for y in [s.midY - f.height / 2, s.minY, s.maxY - f.height] where abs(f.minY - y) < near { f.origin.y = y }
        if f.origin != panel.frame.origin { panel.setFrameOrigin(f.origin) }
    }

    @objc func openPermission() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!)
    }
    @objc func changeTab() {
        pasteView.isHidden = tabs.selectedSegment != 0
        wordView.isHidden = tabs.selectedSegment != 1
        if tabs.selectedSegment == 1 { presets = Store.presets(); reload() }
    }

    // MARK: 一覧
    func reload() {
        let q = clipSearch.stringValue
        shownClips = store.clips.indices.filter { q.isEmpty || store.clips[$0].name.localizedCaseInsensitiveContains(q) }
        var list = words
        for w in store.rules.keys where !list.contains(where: { $0.0 == w }) { list.append((w, count(w))) }
        let s = wordSearch.stringValue.trimmingCharacters(in: .whitespaces)
        if !s.isEmpty {
            list = list.filter { $0.0.localizedCaseInsensitiveContains(s) }
            if !list.contains(where: { $0.0 == s }) { list.insert((s, count(s)), at: 0) }
        }
        shownWords = list
        let selected = selectedWord
        clipTable.reloadData(); wordTable.reloadData(); presetTable.reloadData()
        if let w = selected, let i = shownWords.firstIndex(where: { $0.0 == w }) { wordTable.selectRowIndexes([i], byExtendingSelection: false) }
    }
    func count(_ w: String) -> Int { telops.reduce(0) { $0 + Words.ranges(of: w, in: $1.text).count } }
    var selectedWord: String? {
        let i = wordTable.selectedRow
        return i >= 0 && i < shownWords.count ? shownWords[i].0 : nil
    }
    func controlTextDidChange(_ obj: Notification) { reload() }

    func numberOfRows(in t: NSTableView) -> Int {
        t === clipTable ? shownClips.count : t === wordTable ? shownWords.count : presets.count
    }
    func tableView(_ t: NSTableView, viewFor column: NSTableColumn?, row: Int) -> NSView? {
        let cell = NSStackView()
        cell.orientation = .horizontal; cell.spacing = 6
        func label(_ s: String, _ color: NSColor = .labelColor) -> NSTextField {
            let l = NSTextField(labelWithString: s); l.textColor = color; l.lineBreakMode = .byTruncatingTail
            l.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            return l
        }
        func image(_ i: NSImage?, _ h: CGFloat) -> NSImageView? {
            guard let i = i, i.size.height > 0 else { return nil }
            let v = NSImageView(image: i); v.imageScaling = .scaleProportionallyUpOrDown
            if t !== presetTable {
                v.wantsLayer = true
                v.layer?.backgroundColor = NSColor(white: 0.5, alpha: 1).cgColor
                v.layer?.cornerRadius = 4
            }
            v.heightAnchor.constraint(equalToConstant: h).isActive = true
            v.widthAnchor.constraint(equalToConstant: min(h * i.size.width / i.size.height, 150)).isActive = true
            return v
        }
        if t === clipTable {
            let i = shownClips[row]
            cell.addArrangedSubview(label(i < 9 ? "\(i + 1)" : " ", .tertiaryLabelColor))
            cell.addArrangedSubview(label(store.clips[i].name))
        } else if t === wordTable {
            let (w, n) = shownWords[row]
            cell.addArrangedSubview(label(w))
            cell.addArrangedSubview(label("\(n)", .tertiaryLabelColor))
            if let name = store.rules[w], let p = presets.first(where: { $0.name == name }) {
                if let v = image(p.image, 16) { cell.addArrangedSubview(v) } else { cell.addArrangedSubview(label(name, .secondaryLabelColor)) }
            }
        } else {
            let p = presets[row]
            if let v = image(p.image, 30) { cell.addArrangedSubview(v) } else { cell.addArrangedSubview(label(p.name)) }
            cell.toolTip = p.name
        }
        return cell
    }

    // 並び替え
    func tableView(_ t: NSTableView, pasteboardWriterForRow row: Int) -> NSPasteboardWriting? {
        t === clipTable && clipSearch.stringValue.isEmpty ? "\(row)" as NSString : nil
    }
    func tableView(_ t: NSTableView, validateDrop info: NSDraggingInfo, proposedRow row: Int, proposedDropOperation op: NSTableView.DropOperation) -> NSDragOperation {
        t === clipTable && op == .above ? .move : []
    }
    func tableView(_ t: NSTableView, acceptDrop info: NSDraggingInfo, row: Int, dropOperation: NSTableView.DropOperation) -> Bool {
        guard t === clipTable, let s = info.draggingPasteboard.string(forType: .string), let from = Int(s), from < store.clips.count else { return false }
        let c = store.clips.remove(at: from)
        store.clips.insert(c, at: min(row > from ? row - 1 : row, store.clips.count))
        store.saveClips(); reload()
        return true
    }

    // MARK: 実行の共通部分
    func run(_ label: String, passThrough: Bool = true, _ body: @escaping () throws -> String) {
        if busy { return }
        busy = true
        status.textColor = .secondaryLabelColor; status.stringValue = label
        spinner.startAnimation(nil)
        if passThrough { panel.ignoresMouseEvents = true; panel.alphaValue = 0.75 }
        work.async {
            var text = "", failed = false
            do { text = try body() } catch let f as Failure { text = f.message; failed = true; log("失敗: \(f.message)") } catch { text = "失敗"; failed = true; log("失敗: \(error)") }
            DispatchQueue.main.async {
                self.busy = false
                self.spinner.stopAnimation(nil)
                self.panel.ignoresMouseEvents = false; self.panel.alphaValue = 1
                self.status.textColor = failed ? .systemRed : .secondaryLabelColor
                self.status.stringValue = text
                self.reload()
            }
        }
    }
    func progress(_ s: String) { DispatchQueue.main.async { self.status.stringValue = s } }

    // MARK: ペースト
    @objc func pasteClicked() {
        let r = clipTable.clickedRow
        if r >= 0 && r < shownClips.count { paste(shownClips[r]) }
        disarm()
    }
    func paste(_ i: Int) {
        guard i >= 0, i < store.clips.count else { return }
        let clip = store.clips[i]
        run(clip.name, passThrough: false) {
            let f = try FCP()
            try f.activate()
            DispatchQueue.main.sync { Store.restore(clip.data, to: .general) }
            try f.pasteConnected()
            return clip.name
        }
    }
    /// 現在 Final Cut で選ばれているものを1つ追加
    func grab(_ f: FCP) throws -> [[String: Data]] {
        let before = NSPasteboard.general.changeCount
        try f.copy()
        guard waitFor(2, { NSPasteboard.general.changeCount != before ? true : nil }) != nil else { throw Failure("コピー不可") }
        pause(0.1)
        return DispatchQueue.main.sync { Store.snapshot(.general) }
    }
    @objc func addSelection() {
        disarm()
        run("追加") {
            let f = try FCP()
            try f.activate()
            let data = try self.grab(f)
            DispatchQueue.main.sync {
                self.store.clips.append(Clip(name: "テロップ \(self.store.clips.count + 1)", data: data))
                self.store.saveClips()
            }
            return "\(self.store.clips.count)件"
        }
    }
    /// 開いているタイムライン（コピー元）の中身をまとめて取り込む
    @objc func importTimeline() {
        if !store.clips.isEmpty && !importArmed {
            disarm()
            importArmed = true
            importButton.title = "上書きを確定"; importButton.bezelColor = .systemRed
            return
        }
        disarm()
        run("取込") {
            let f = try FCP()
            try f.activate()
            let (table, wasClosed) = try f.openIndex(filter: ["すべて", "All"])
            defer { if wasClosed { f.closeIndex() } }
            let rows = f.rows(table)
            var out: [Clip] = []
            for (n, row) in rows.enumerated() {
                if escPressed { throw Failure("中止") }
                let name = f.rowName(row)
                self.progress("取込 \(n + 1)/\(rows.count)")
                if name.isEmpty || name == "ギャップ" || name == "Gap" { continue }
                try f.click(row, in: table)
                pause(0.15)
                out.append(Clip(name: name, data: try self.grab(f)))
            }
            if out.isEmpty { throw Failure("取り込むものがありません") }
            DispatchQueue.main.sync { self.store.clips = out; self.store.saveClips() }
            log("取込 \(out.count)件")
            return "\(out.count)件"
        }
    }
    @objc func deleteClip() {
        let r = clipTable.selectedRow
        guard r >= 0, r < shownClips.count else { return }
        if !deleteArmed {
            deleteArmed = true
            deleteButton.title = "削除を確定"; deleteButton.bezelColor = .systemRed
            return
        }
        store.clips.remove(at: shownClips[r]); store.saveClips(); disarm(); reload()
    }
    func disarm() {
        deleteArmed = false; deleteButton.title = "削除"; deleteButton.bezelColor = nil
        importArmed = false; importButton.title = "取込"; importButton.bezelColor = nil
    }

    // MARK: 単語
    /// インデックスのタイトルを順に開いて、文章を読む
    @objc func readTelops() {
        run("読込") {
            let f = try FCP()
            try f.activate()
            let (table, wasClosed) = try f.openIndex(filter: ["タイトル", "Titles"])
            defer { if wasClosed { f.closeIndex() } }
            let rows = f.rows(table)
            var out: [Telop] = []
            for (n, row) in rows.enumerated() {
                if escPressed { throw Failure("中止") }
                self.progress("読込 \(n + 1)/\(rows.count)")
                try f.click(row, in: table)
                pause(0.2)
                f.showTextInspector()
                if let a = f.textArea { out.append(Telop(row: n, text: a.text)) }
                else if n < 3 { log("文字欄なし 行\(n)") }
            }
            if out.isEmpty { throw Failure("テロップが読めません") }
            var tally: [String: Int] = [:]
            for t in out {
                let flat = t.text.replacingOccurrences(of: "\n", with: "").replacingOccurrences(of: "\u{2028}", with: "")
                for w in Words.split(flat) where Words.worth(w) { tally[w, default: 0] += 1 }
            }
            DispatchQueue.main.sync {
                self.telops = out
                self.words = tally.sorted { $0.value != $1.value ? $0.value > $1.value : $0.key < $1.key }.map { ($0.key, $0.value) }
            }
            log("読込 テロップ\(out.count) 単語\(tally.count)")
            return "テロップ \(out.count)"
        }
    }
    @objc func wordClicked() {}
    @objc func presetClicked() {
        let r = presetTable.clickedRow
        presetTable.deselectAll(nil)
        guard r >= 0, r < presets.count, let w = selectedWord else { return }
        store.rules[w] = presets[r].name
        store.saveRules(); reload()
        apply([w: presets[r].name])
    }
    @objc func applyAll() { if !store.rules.isEmpty { apply(store.rules) } }
    @objc func removeRule() {
        if let w = selectedWord { store.rules[w] = nil; store.saveRules(); reload() }
    }
    func apply(_ rules: [String: String]) {
        let names = presets.map { $0.name }
        let read = telops
        run("適用") {
            if read.isEmpty { throw Failure("未読込") }
            let f = try FCP()
            try f.activate()
            let (table, wasClosed) = try f.openIndex(filter: ["タイトル", "Titles"])
            defer { if wasClosed { f.closeIndex() } }
            let rows = f.rows(table)
            let targets = read.filter { t in rules.keys.contains { !Words.ranges(of: $0, in: t.text).isEmpty } }
            var done = 0
            for (n, t) in targets.enumerated() {
                if escPressed { throw Failure("中止") }
                self.progress("適用 \(n + 1)/\(targets.count)")
                guard t.row < rows.count else { throw Failure("再読込が必要") }
                try f.click(rows[t.row], in: table)
                pause(0.15)
                f.showTextInspector()
                guard waitFor(2, { f.textArea.flatMap { $0.text == t.text ? $0 : nil } }) != nil else { throw Failure("再読込が必要") }
                // 長い単語を後にして、重なった所は長い方を残す
                for (word, preset) in rules.sorted(by: { $0.key.count < $1.key.count }) {
                    for range in Words.ranges(of: word, in: t.text) {
                        guard let area = f.textArea else { throw Failure("文字欄なし") }
                        try f.select(range, in: area)
                        try f.applyPreset(preset, all: names)
                        done += 1
                    }
                }
            }
            log("適用 \(done)か所")
            return "\(done)か所"
        }
    }

    // MARK: ショートカット ⌃⌥1〜9 でペースト、⌃⌥0 で表示
    func hotkeys() {
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, event, ctx in
            var id = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil,
                              MemoryLayout<EventHotKeyID>.size, nil, &id)
            Unmanaged<Controller>.fromOpaque(ctx!).takeUnretainedValue().hotkey(Int(id.id))
            return noErr
        }, 1, &spec, Unmanaged.passUnretained(self).toOpaque(), nil)
        let codes = [kVK_ANSI_0, kVK_ANSI_1, kVK_ANSI_2, kVK_ANSI_3, kVK_ANSI_4, kVK_ANSI_5, kVK_ANSI_6, kVK_ANSI_7, kVK_ANSI_8, kVK_ANSI_9]
        for (i, c) in codes.enumerated() {
            var ref: EventHotKeyRef?
            RegisterEventHotKey(UInt32(c), UInt32(controlKey | optionKey), EventHotKeyID(signature: OSType(0x54455250), id: UInt32(i)),
                                GetApplicationEventTarget(), 0, &ref)
        }
    }
    func hotkey(_ n: Int) {
        if n == 0 {
            if panel.isVisible { panel.orderOut(nil) } else { panel.orderFrontRegardless() }
            return
        }
        // キーを離してから貼る（押している修飾キーが混ざらないように）
        work.async {
            _ = waitFor(1.5) { CGEventSource.flagsState(.combinedSessionState).intersection([.maskControl, .maskAlternate]).isEmpty ? true : nil }
            DispatchQueue.main.async { self.paste(n - 1) }
        }
    }
}

var controller: Controller?

@_cdecl("telop_main")
public func telopMain() {
    MainActor.assumeIsolated {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        controller = Controller()
        app.delegate = controller
        app.run()
    }
}
