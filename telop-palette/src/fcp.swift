import Cocoa
import ApplicationServices

/// Final Cut の画面を操作する。すべて裏の順番待ち（work）で呼ぶ。
final class FCP {
    let app: NSRunningApplication
    let ax: AXUIElement
    private var cachedPopup: AXUIElement?
    private var cachedText: AXUIElement?

    init() throws {
        guard AXIsProcessTrusted() else { throw Failure("アクセシビリティ未許可") }
        guard let a = NSRunningApplication.runningApplications(withBundleIdentifier: fcpID).first else { throw Failure("Final Cut 未起動") }
        app = a
        ax = AXUIElementCreateApplication(a.processIdentifier)
        AXUIElementSetMessagingTimeout(ax, 2)
    }

    var window: AXUIElement? {
        if let w: AXUIElement = ax.attr(kAXMainWindowAttribute) { return w }
        let ws: [AXUIElement] = ax.attr(kAXWindowsAttribute) ?? []
        return ws.first
    }

    func activate() throws {
        DispatchQueue.main.sync {
            NSApp.yieldActivation(to: app)
            _ = app.activate()
        }
        ax.set("AXFrontmost", kCFBooleanTrue)
        if waitFor(3, { NSWorkspace.shared.frontmostApplication?.bundleIdentifier == fcpID ? true : nil }) == nil {
            throw Failure("Final Cut を前面にできません")
        }
    }

    // MARK: メニュー（ショートカットで探すので、表示の言葉に左右されない）
    private func menuItem(char: String, modifiers: Int) -> AXUIElement? {
        guard let bar: AXUIElement = ax.attr(kAXMenuBarAttribute) else { return nil }
        for top in bar.children {
            for menu in top.children {
                for item in menu.children {
                    let c: String? = item.attr("AXMenuItemCmdChar")
                    let m: Int? = item.attr("AXMenuItemCmdModifiers")
                    if c?.uppercased() == char && m == modifiers { return item }
                }
            }
        }
        return nil
    }
    func copy() throws {
        guard let i = menuItem(char: "C", modifiers: 0), i.perform(kAXPressAction) else { throw Failure("コピー不可") }
    }
    /// 接続クリップとしてペースト（⌥V）
    func pasteConnected() throws {
        if let i = menuItem(char: "V", modifiers: 10), i.perform(kAXPressAction) { return }
        try activate()
        postKey(9, .maskAlternate)
    }

    // MARK: タイムラインインデックス
    private func indexTable(in w: AXUIElement) -> AXUIElement? {
        w.find { e in
            guard e.role == "AXTable" || e.role == "AXOutline" else { return false }
            let header: AXUIElement? = e.attr("AXHeader")
            let cols: [AXUIElement] = e.attr("AXColumns") ?? []
            var names: [String] = header?.children.map { $0.title } ?? []
            for c in cols {
                names.append(c.title)
                if let h: AXUIElement = c.attr("AXHeader") { names.append(h.title) }
            }
            return names.contains("位置") || names.contains("Position")
        }
    }

    /// インデックスを開いて、指定の絞り込みにする。閉じていた場合は true を返す
    func openIndex(filter: [String]) throws -> (table: AXUIElement, wasClosed: Bool) {
        guard let w = window else { throw Failure("Final Cut の画面なし") }
        var closed = false
        if indexTable(in: w) == nil {
            guard let t = w.find({ ["インデックス", "Index"].contains($0.title) || ["インデックス", "Index"].contains($0.desc) }) else { throw Failure("インデックスが見つかりません") }
            t.perform(kAXPressAction)
            closed = true
        }
        guard waitFor(3, { indexTable(in: w) }) != nil else { throw Failure("インデックスを開けません") }
        // 上の切り替えは「クリップ」
        if let clips = w.find({ $0.role == "AXRadioButton" && ["クリップ", "Clips"].contains($0.title) }), (clips.attr(kAXValueAttribute) as Int?) != 1 {
            clips.perform(kAXPressAction); pause(0.3)
        }
        if let b = w.find({ ($0.role == "AXRadioButton" || $0.role == "AXCheckBox") && (filter.contains($0.title) || filter.contains($0.desc)) }) {
            b.perform(kAXPressAction); pause(0.4)
        }
        guard let table = indexTable(in: w) else { throw Failure("インデックスが見つかりません") }
        return (table, closed)
    }

    func closeIndex() {
        guard let w = window, let t = w.find({ ["インデックス", "Index"].contains($0.title) || ["インデックス", "Index"].contains($0.desc) }) else { return }
        t.perform(kAXPressAction)
    }

    func rows(_ table: AXUIElement) -> [AXUIElement] { table.attr(kAXRowsAttribute) ?? [] }

    func rowName(_ row: AXUIElement) -> String {
        let cells = row.children
        guard let first = cells.first else { return "" }
        if let t = first.find(limit: 50, { $0.role == "AXStaticText" || $0.role == "AXTextField" }) { return t.text }
        return first.text
    }

    /// 行を実際にクリックする（選択と再生ヘッドの移動が確実に起きる）
    func click(_ row: AXUIElement, in table: AXUIElement) throws {
        row.perform("AXScrollToVisible")
        var area: AXUIElement = table
        if let p: AXUIElement = table.attr(kAXParentAttribute), p.role == "AXScrollArea" { area = p }
        var r = row.frame
        if !area.frame.insetBy(dx: 0, dy: 2).contains(CGPoint(x: r.minX + 40, y: r.midY)) {
            table.set(kAXSelectedRowsAttribute, [row] as CFArray)
            row.perform("AXScrollToVisible")
            pause(0.2)
            r = row.frame
        }
        let p = CGPoint(x: r.minX + 60, y: r.midY)
        guard area.frame.contains(p) else { throw Failure("行が画面外") }
        postClick(p)
    }

    // MARK: インスペクタ
    var presetPopup: AXUIElement? {
        if let c = cachedPopup, c.role == "AXPopUpButton", c.frame.width > 0 { return c }
        let isPreset = { (e: AXUIElement) -> Bool in
            e.role == "AXPopUpButton" && (e.desc.contains("シェイププリセット") || e.desc.contains("Shape Preset"))
        }
        cachedPopup = window?.find(isPreset)
        return cachedPopup
    }
    var textArea: AXUIElement? {
        guard let w = window, let pop = presetPopup else { return nil }
        let pf = pop.frame
        let fits = { (e: AXUIElement) -> Bool in e.frame.minY >= pf.minY && abs(e.frame.minX - pf.minX) < 80 }
        if let c = cachedText, c.role == "AXTextArea", fits(c) { return c }
        // プリセットのすぐ下にある文字欄
        cachedText = w.all { $0.role == "AXTextArea" }.filter(fits).min { $0.frame.minY < $1.frame.minY }
        return cachedText
    }

    /// 文字の設定が出ていなければ、インスペクタをテキストに切り替える
    func showTextInspector() {
        if presetPopup != nil { return }
        guard let w = window else { return }
        let names = ["テキストインスペクタ", "テキスト", "Text Inspector", "Text"]
        if let tab = w.find({ ($0.role == "AXRadioButton" || $0.role == "AXCheckBox") && (names.contains($0.title) || names.contains($0.desc)) }) {
            tab.perform(kAXPressAction); pause(0.4)
        } else {
            for e in w.all({ $0.role == "AXRadioButton" || $0.role == "AXCheckBox" }).prefix(60) { log("  切替 [\(e.title)] [\(e.desc)]") }
        }
    }

    func select(_ range: NSRange, in area: AXUIElement) throws {
        area.set(kAXFocusedAttribute, kCFBooleanTrue)
        var r = CFRange(location: range.location, length: range.length)
        if let v = AXValueCreate(.cfRange, &r), area.set(kAXSelectedTextRangeAttribute, v) {
            pause(0.1)
            var got = CFRange()
            if let g: AXValue = area.attr(kAXSelectedTextRangeAttribute), AXValueGetValue(g, .cfRange, &got),
               got.location == r.location, got.length == r.length { return }
        }
        // 直接選べないときはキーで選ぶ
        log("文字の選択をキー操作に切り替え")
        let f = area.frame
        postClick(CGPoint(x: f.minX + 6, y: f.minY + 8))
        postKey(126, .maskCommand)                       // 先頭へ
        let s = area.text as NSString
        let before = s.substring(to: range.location).count
        let length = s.substring(with: range).count
        for _ in 0..<before { postKey(124) }
        for _ in 0..<length { postKey(124, .maskShift) }
    }

    /// 開いたプリセット一覧から、名前のプリセットを選ぶ
    func applyPreset(_ name: String, all names: [String]) throws {
        guard let pop = presetPopup else { throw Failure("プリセット欄なし") }
        DispatchQueue.global().async { pop.perform(kAXPressAction) }
        guard let menu: AXUIElement = waitFor(5, { pop.children.first { $0.role == "AXMenu" && !$0.children.isEmpty } }) else {
            throw Failure("プリセット一覧が開きません")
        }
        let items = menu.children
        func label(_ e: AXUIElement) -> String {
            if !e.title.isEmpty { return e.title }
            if !e.desc.isEmpty { return e.desc }
            return e.find(limit: 20, { !$0.text.isEmpty })?.text ?? ""
        }
        var target = items.first { label($0) == name }
        if target == nil {
            // 名前が読めない項目は、並び順で対応させる（一覧の最後のまとまりがプリセット）
            let enabled = items.map { (($0.attr(kAXEnabledAttribute) as Bool?) ?? true, $0) }
            var tail: [AXUIElement] = []
            for (on, e) in enabled.reversed() {
                if !on && label(e).isEmpty && e.frame.height < 14 { break }
                tail.insert(e, at: 0)
            }
            if tail.count == names.count, let i = names.firstIndex(of: name) { target = tail[i] }
            else {
                log("プリセット一覧の形が想定と違います: 全\(items.count) 末尾\(tail.count) ファイル\(names.count)")
                for (i, e) in items.enumerated().prefix(130) { log("  \(i) [\(label(e))] h=\(Int(e.frame.height)) on=\((e.attr(kAXEnabledAttribute) as Bool?) ?? true)") }
            }
        }
        guard let t = target else {
            menu.perform(kAXCancelAction); pause(0.1)
            throw Failure("プリセットが見つかりません")
        }
        guard t.perform(kAXPressAction) else { menu.perform(kAXCancelAction); throw Failure("プリセットを選べません") }
        pause(0.35)
    }
}
