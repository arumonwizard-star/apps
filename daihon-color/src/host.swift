// 台本カラーの外枠。Pages を操作する許可がこの実行ファイルに付くので、変更・再作成しない。
// 中身は Resources/core.js（main() を1回呼んで終わる）。画面・通知は出さない。
import Cocoa
import JavaScriptCore

let base = NSHomeDirectory() + "/Applications/.daihon-color"
try? FileManager.default.createDirectory(atPath: base, withIntermediateDirectories: true)
func path(_ n: String) -> String { base + "/" + (n as NSString).lastPathComponent }
func log(_ s: String) {
    let f = DateFormatter(); f.dateFormat = "MM/dd HH:mm:ss.SSS"
    let line = "[\(f.string(from: Date()))] \(s)\n"
    let p = path("log.txt")
    var old = (try? String(contentsOfFile: p, encoding: .utf8)) ?? ""
    if old.count > 60000 { old = String(old.suffix(30000)) }
    try? (old + line).write(toFile: p, atomically: true, encoding: .utf8)
}
NSApplication.shared.setActivationPolicy(.prohibited)
guard NSRunningApplication.runningApplications(withBundleIdentifier: "jp.yuito.daihoncolor").count <= 1 else { exit(0) }
guard let res = Bundle.main.resourcePath, let src = try? String(contentsOfFile: res + "/core.js", encoding: .utf8),
      let ctx = JSContext() else { log("core.js が読めません"); exit(1) }
ctx.exceptionHandler = { _, e in log("エラー: \(e?.toString() ?? "")") }
let appleScript: @convention(block) (String) -> [String: String] = { code in
    var err: NSDictionary?
    let r = NSAppleScript(source: code)?.executeAndReturnError(&err)
    if let err = err { return ["error": "\(err[NSAppleScript.errorNumber] ?? "") \(err[NSAppleScript.errorMessage] ?? "")"] }
    return ["value": r?.stringValue ?? ""]
}
let readFile: @convention(block) (String) -> String = { (try? String(contentsOfFile: path($0), encoding: .utf8)) ?? "" }
let writeFile: @convention(block) (String, String) -> Void = { try? $1.write(toFile: path($0), atomically: true, encoding: .utf8) }
let logJS: @convention(block) (String) -> Void = { log($0) }
ctx.setObject(appleScript, forKeyedSubscript: "appleScript" as NSString)
ctx.setObject(readFile, forKeyedSubscript: "readFile" as NSString)
ctx.setObject(writeFile, forKeyedSubscript: "writeFile" as NSString)
ctx.setObject(logJS, forKeyedSubscript: "log" as NSString)
ctx.evaluateScript(src)
ctx.objectForKeyedSubscript("main")?.call(withArguments: [])
exit(0)
