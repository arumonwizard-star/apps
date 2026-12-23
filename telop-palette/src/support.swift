import Cocoa
import ApplicationServices

let home = FileManager.default.homeDirectoryForCurrentUser
let dataDir = home.appendingPathComponent("Library/Application Support/テロップパレット")
let logURL = home.appendingPathComponent("Applications/.apps-updater/telop.log")
let fcpID = "com.apple.FinalCut"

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

struct Failure: Error { let message: String; init(_ m: String) { message = m } }

// MARK: - アクセシビリティ
extension AXUIElement {
    func attr<T>(_ name: String) -> T? {
        var v: CFTypeRef?
        guard AXUIElementCopyAttributeValue(self, name as CFString, &v) == .success else { return nil }
        return v as? T
    }
    var role: String { attr(kAXRoleAttribute) ?? "" }
    var title: String { attr(kAXTitleAttribute) ?? "" }
    var desc: String { attr(kAXDescriptionAttribute) ?? "" }
    var text: String { attr(kAXValueAttribute) ?? "" }
    var children: [AXUIElement] { attr(kAXChildrenAttribute) ?? [] }
    var frame: CGRect {
        var p = CGPoint.zero, s = CGSize.zero
        if let v: AXValue = attr(kAXPositionAttribute) { AXValueGetValue(v, .cgPoint, &p) }
        if let v: AXValue = attr(kAXSizeAttribute) { AXValueGetValue(v, .cgSize, &s) }
        return CGRect(origin: p, size: s)
    }
    @discardableResult func set(_ name: String, _ value: CFTypeRef) -> Bool {
        AXUIElementSetAttributeValue(self, name as CFString, value) == .success
    }
    @discardableResult func perform(_ action: String) -> Bool { AXUIElementPerformAction(self, action as CFString) == .success }
    /// 幅優先で探す
    func find(limit: Int = 30000, _ match: (AXUIElement) -> Bool) -> AXUIElement? {
        var queue = [self], i = 0
        while i < queue.count && i < limit {
            let e = queue[i]; i += 1
            if match(e) { return e }
            let r = e.role
            // 表の中身は数が多いので、表そのものだけを見る
            if r != "AXTable" && r != "AXOutline" { queue.append(contentsOf: e.children) }
        }
        return nil
    }
    func all(limit: Int = 30000, _ match: (AXUIElement) -> Bool) -> [AXUIElement] {
        var queue = [self], i = 0, out: [AXUIElement] = []
        while i < queue.count && i < limit {
            let e = queue[i]; i += 1
            if match(e) { out.append(e) }
            let r = e.role
            if r != "AXTable" && r != "AXOutline" { queue.append(contentsOf: e.children) }
        }
        return out
    }
}

func pause(_ s: Double) { Thread.sleep(forTimeInterval: s) }

/// 条件がそろうまで待つ
func waitFor<T>(_ seconds: Double, _ body: () -> T?) -> T? {
    let end = Date().addingTimeInterval(seconds)
    repeat {
        if let v = body() { return v }
        pause(0.05)
    } while Date() < end
    return nil
}

func postKey(_ code: CGKeyCode, _ flags: CGEventFlags = []) {
    let src = CGEventSource(stateID: .hidSystemState)
    for down in [true, false] {
        let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down)
        e?.flags = flags
        e?.post(tap: .cghidEventTap)
    }
    pause(0.03)
}

func postClick(_ p: CGPoint) {
    let back = CGEvent(source: nil)?.location
    let src = CGEventSource(stateID: .hidSystemState)
    for t in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        let e = CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: p, mouseButton: .left)
        e?.flags = []
        e?.post(tap: .cghidEventTap)
        pause(0.03)
    }
    if let back = back { pause(0.03); CGWarpMouseCursorPosition(back) }
}

var escPressed: Bool { CGEventSource.keyState(.combinedSessionState, key: 53) }
