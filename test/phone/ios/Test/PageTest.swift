import XCTest

/// The finger for `../page.ts` in Safari. Touches made by a script arrive even where a finger's do not,
/// so these come from the system. What to do next is asked from `run.mjs`, which also knows what came of it.
final class PageTest: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let home = "http://localhost:8098/"

  func next() -> String {
    let done = expectation(description: "next")
    var said = ""
    URLSession.shared.dataTask(with: URL(string: home + "next")!) { data, _, _ in said = String(data: data ?? Data(), encoding: .utf8) ?? ""; done.fulfill() }.resume()
    wait(for: [done], timeout: 30)
    return said
  }
  func shot(_ name: String) {
    let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    a.name = name
    a.lifetime = .keepAlways
    add(a)
  }
  /// Waiting for an element also waits for the page to come to rest, which one that draws never does. Its place is enough.
  func find(_ name: String) -> XCUICoordinate? {
    let e = app.webViews.descendants(matching: .any)[name].firstMatch
    guard e.waitForExistence(timeout: 20) else { print("NOTE there is no \(name)"); shot("no-\(name)"); return nil }
    let f = e.frame
    return app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX, dy: f.midY))
  }

  /// Safari explains itself over a page that is new to it, and takes the first touch for that.
  func clearTips() {
    let close = app.buttons["Close"].firstMatch
    // It can leave by itself at any moment. A snapshot then throws, where a tap would fail the test.
    guard close.waitForExistence(timeout: 6), let at = try? close.snapshot().frame else { return }
    print("NOTE closing a tip of Safari")
    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: at.midX, dy: at.midY)).tap()
    sleep(1)
  }

  func testPage() {
    XCUIDevice.shared.orientation = .portrait
    // What an earlier try left open would take part.
    app.terminate()
    // The very first link only opens Safari's start page.
    XCUIDevice.shared.system.open(URL(string: home + "404.html")!)
    sleep(6)
    XCUIDevice.shared.system.open(URL(string: home + "start")!)
    var last = ""
    let end = Date().addingTimeInterval(600)
    while Date() < end {
      let now = next()
      if now == last || now.isEmpty { usleep(300_000); continue }
      if last.isEmpty { clearTips() }
      last = now
      if now.hasSuffix(" done") { shot("end"); return }
      let words = now.split(separator: " ", maxSplits: 2).map(String.init), what = words[1], name = words.count > 2 ? words[2] : ""
      print("NOTE \(now)")
      usleep(600_000)
      shot(now)
      switch what {
      case "press":
        find(name)?.tap()
        if name == "Sensors" {
          let allow = app.alerts.buttons["Allow"].firstMatch
          // A slow machine may take long to ask. Where nothing is asked the page goes on by itself.
          for _ in 0..<30 {
            if allow.waitForExistence(timeout: 2) { shot("asked"); allow.tap(); break }
            if next() != now { break }
          }
        }
      case "push":
        if let at = find(name) { at.press(forDuration: 0.1, thenDragTo: at.withOffset(CGVector(dx: 90, dy: 0)), withVelocity: .slow, thenHoldForDuration: 0.8) }
      case "fling":
        if let at = find(name) { at.withOffset(CGVector(dx: 0, dy: 70)).press(forDuration: 0.02, thenDragTo: at.withOffset(CGVector(dx: 0, dy: -90)), withVelocity: XCUIGestureVelocity(rawValue: 1500), thenHoldForDuration: 0) }
      case "type":
        app.typeText(name)
        shot("typed")
        find("Send")?.tap()
      case "turn": XCUIDevice.shared.orientation = name == "back" ? .portrait : .landscapeLeft
      case "leave":
        XCUIDevice.shared.press(.home)
        sleep(3)
        app.activate()
      default: break
      }
    }
    XCTFail("the page did not come to its end")
  }
}
