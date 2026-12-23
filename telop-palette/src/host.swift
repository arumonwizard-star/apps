// テロップパレットの外枠。アクセシビリティの許可はこの実行ファイルに付くので、
// 許可が外れないように、ここは一度作ったら作り直さない。中身は core.dylib。
import Foundation
let core = Bundle.main.bundlePath + "/Contents/Resources/core.dylib"
guard let h = dlopen(core, RTLD_NOW), let s = dlsym(h, "telop_main") else {
    FileHandle.standardError.write("core.dylib を読めません: \(String(cString: dlerror()))\n".data(using: .utf8)!)
    exit(1)
}
typealias Main = @convention(c) () -> Void
unsafeBitCast(s, to: Main.self)()
