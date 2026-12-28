import Foundation
import WebKit

/// Hands the game its own files from the app: carga://game/index.html is Web/index.html.
final class GameFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "carga"
    static let start = URL(string: "carga://game/index.html")!

    private let folder = Bundle.main.bundleURL.appendingPathComponent("Web", isDirectory: true).standardizedFileURL
    private let types = [
        "html": "text/html; charset=utf-8",
        "js": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8",
        "mp3": "audio/mpeg",
        "jpg": "image/jpeg",
        "woff": "font/woff",
        "woff2": "font/woff2"
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let file = folder.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(folder.path + "/"), let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            answer(task, url: url, status: 404, type: "text/plain", data: Data())
            return
        }
        answer(task, url: url, status: 200, type: types[file.pathExtension.lowercased()] ?? "application/octet-stream", data: data)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        // every file is handed over at once in start, so nothing is left to stop
    }

    private func answer(_ task: WKURLSchemeTask, url: URL, status: Int, type: String, data: Data) {
        let headers = [
            "Content-Type": type,
            "Content-Length": String(data.count),
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-cache"
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else {
            task.didFailWithError(URLError(.badServerResponse))
            return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }
}
