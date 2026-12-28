// film <url> <frames dir> <width> <height>: loads the page with no window on screen, then asks it for one
// frame at a time (window._film.step()) and saves each as a JPEG until the page says the film is over.
import AppKit
import WebKit
let a = CommandLine.arguments
let url = URL(string: a[1])!, dir = URL(fileURLWithPath: a[2]), w = Double(a[3])!, h = Double(a[4])!
var n = 0
let conf = WKSnapshotConfiguration(); conf.snapshotWidth = NSNumber(value: w)
func frame(_ v: WKWebView) {
    v.evaluateJavaScript("window._film ? (window._film.step() ? 1 : 0) : (window._err || -1)") { r, e in
        if let e { print("film: \(e)"); exit(1) }
        if let failed = r as? String { print("film: the page failed: \(failed)"); exit(1) }
        let s = (r as? Int) ?? -1
        if s < 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { frame(v) }; return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) {
            v.takeSnapshot(with: conf) { img, err in
                guard let img, let t = img.tiffRepresentation, let rep = NSBitmapImageRep(data: t),
                      let jpg = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.92]) else { print("film: \(String(describing: err))"); exit(1) }
                try! jpg.write(to: dir.appendingPathComponent(String(format: "f%05d.jpg", n))); n += 1
                if n % 100 == 0 { print("film: \(n) frames") }
                if s == 0 {
                    v.evaluateJavaScript("JSON.stringify(window._film.cues)") { c, _ in
                        try! ((c as? String) ?? "[]").write(to: dir.appendingPathComponent("cues.json"), atomically: true, encoding: .utf8)
                        print("film: done, \(n) frames"); exit(0)
                    }
                    return
                }
                frame(v)
            }
        }
    }
}
final class D: NSObject, WKNavigationDelegate {
    func webView(_ v: WKWebView, didFinish _: WKNavigation!) { DispatchQueue.main.asyncAfter(deadline: .now() + 3) { frame(v) } }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
let web = WKWebViewConfiguration()
web.websiteDataStore = .nonPersistent()   // never record yesterday's cached scripts
web.userContentController.addUserScript(WKUserScript(source: "addEventListener('error', e => window._err = e.message); addEventListener('unhandledrejection', e => window._err = String(e.reason));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
let v = WKWebView(frame: NSRect(x: 0, y: 0, width: w, height: h), configuration: web)
let sel = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
if v.responds(to: sel) { typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void; unsafeBitCast(v.method(for: sel), to: F.self)(v, sel, false) }
let win = NSWindow(contentRect: NSRect(x: -30000, y: -30000, width: w, height: h), styleMask: [.borderless], backing: .buffered, defer: false); win.contentView = v; win.orderBack(nil)
let d = D(); v.navigationDelegate = d
v.load(URLRequest(url: url))
DispatchQueue.main.asyncAfter(deadline: .now() + 3000) { print("film: gave up at \(n) frames"); exit(1) }
app.run()
