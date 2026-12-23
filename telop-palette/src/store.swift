import Cocoa

/// 保存しておくテロップ1つ（Final Cut のコピー内容そのもの）
struct Clip: Codable {
    var name: String
    var data: [[String: Data]]
}

struct Preset {
    let name: String
    let image: NSImage?
}

final class Store {
    var clips: [Clip] = []
    var rules: [String: String] = [:]          // 単語 → プリセット名

    private let clipsURL = dataDir.appendingPathComponent("clips.plist")
    private let rulesURL = dataDir.appendingPathComponent("rules.json")

    init() {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        if let d = try? Data(contentsOf: clipsURL), let c = try? PropertyListDecoder().decode([Clip].self, from: d) { clips = c }
        if let d = try? Data(contentsOf: rulesURL), let r = try? JSONDecoder().decode([String: String].self, from: d) { rules = r }
    }
    func saveClips() {
        let e = PropertyListEncoder(); e.outputFormat = .binary
        if let d = try? e.encode(clips) { try? d.write(to: clipsURL, options: .atomic) }
    }
    func saveRules() {
        if let d = try? JSONEncoder().encode(rules) { try? d.write(to: rulesURL, options: .atomic) }
    }

    static func presets() -> [Preset] {
        let dir = home.appendingPathComponent("Library/Application Support/Motion/Library/Text Styles.localized")
        let files = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        return files.filter { $0.hasSuffix(".molo") }.map { String($0.dropLast(5)) }
            .sorted { $0.localizedStandardCompare($1) == .orderedAscending }
            .map { Preset(name: $0, image: NSImage(contentsOf: dir.appendingPathComponent($0 + "_menu.png"))) }
    }

    static func snapshot(_ pb: NSPasteboard) -> [[String: Data]] {
        (pb.pasteboardItems ?? []).map { item in
            var d: [String: Data] = [:]
            for t in item.types { if let v = item.data(forType: t) { d[t.rawValue] = v } }
            return d
        }
    }
    static func restore(_ data: [[String: Data]], to pb: NSPasteboard) {
        pb.clearContents()
        pb.writeObjects(data.map { d in
            let item = NSPasteboardItem()
            for (t, v) in d { item.setData(v, forType: NSPasteboard.PasteboardType(t)) }
            return item
        })
    }
}

/// テロップの文章を単語に分ける
enum Words {
    static func split(_ s: String) -> [String] {
        let cf = s as CFString
        let t = CFStringTokenizerCreate(nil, cf, CFRangeMake(0, CFStringGetLength(cf)), kCFStringTokenizerUnitWord,
                                        Locale(identifier: "ja_JP") as CFLocale)
        var out: [String] = []
        while !CFStringTokenizerAdvanceToNextToken(t).isEmpty {
            let r = CFStringTokenizerGetCurrentTokenRange(t)
            out.append((s as NSString).substring(with: NSRange(location: r.location, length: r.length)))
        }
        return out
    }
    static func worth(_ w: String) -> Bool {
        let u = w.unicodeScalars
        if !u.contains(where: { CharacterSet.alphanumerics.contains($0) }) { return false }
        if u.allSatisfy({ (0x3041...0x309F).contains($0.value) }) { return w.count >= 3 }
        if u.count == 1, let c = u.first { return (0x4E00...0x9FFF).contains(c.value) }
        return true
    }
    /// 改行をまたいでいても見つける。返すのは元の文章の中の位置（UTF-16）
    static func ranges(of word: String, in text: String) -> [NSRange] {
        var plain: [unichar] = [], map: [Int] = []
        for (i, c) in Array(text.utf16).enumerated() where c != 10 && c != 13 && c != 0x2028 && c != 0x2029 {
            plain.append(c); map.append(i)
        }
        let s = String(utf16CodeUnits: plain, count: plain.count) as NSString
        var out: [NSRange] = [], from = 0
        while from < s.length {
            let r = s.range(of: word, options: [], range: NSRange(location: from, length: s.length - from))
            if r.location == NSNotFound { break }
            let a = map[r.location], b = map[r.location + r.length - 1]
            out.append(NSRange(location: a, length: b - a + 1))
            from = r.location + r.length
        }
        return out
    }
}
