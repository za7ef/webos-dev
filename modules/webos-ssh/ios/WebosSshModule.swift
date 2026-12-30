import ExpoModulesCore
import Webosdev
import UIKit

// Bridge to the Go engine. Every blocking call runs on a global queue so an upload or an install
// never blocks the status calls (progress) that the UI polls meanwhile.
private let q = DispatchQueue.global(qos: .userInitiated)
// Pointer moves stay in order on their own serial queue.
private let ptrQ = DispatchQueue(label: "webosdev.pointer", qos: .userInteractive)

// Keeps the work alive for a short while if the app goes to the background mid-upload.
private func bg<T>(_ name: String, _ body: () throws -> T) rethrows -> T {
  var task = UIBackgroundTaskIdentifier.invalid
  DispatchQueue.main.sync { task = UIApplication.shared.beginBackgroundTask(withName: name, expirationHandler: nil) }
  defer { if task != .invalid { DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(task) } } }
  return try body()
}

// iOS pointer path: fire-and-forget. JS used to await each move's promise, and on iOS that promise
// resolves through the main thread; while touches are being handled (120 Hz on ProMotion) the resolve
// can lag, the JS "sending" gate stays closed, and moves go out in a burst: the periodic hitch.
// Now JS hands the message over and returns at once; the serial queue keeps order. If the queue is
// already 3 deep (Wi-Fi stall), the call returns false and JS keeps adding up the move instead.
private var ptrPending = 0
private var ptrLastErr = ""
private let ptrLock = NSLock()

public class WebosSshModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WebosSsh")

    AsyncFunction("fetchKey") { (host: String, passphrase: String, timeoutSec: Int) throws -> String in
      var err: NSError?
      let r = WebosdevFetchKey(host, passphrase, timeoutSec, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("keyFingerprint") { (key: String, passphrase: String) throws -> String in
      var err: NSError?
      let r = WebosdevKeyFingerprint(key, passphrase, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("connect") { (id: String, host: String, port: Int, key: String, passphrase: String, hostFP: String, timeoutSec: Int) throws -> String in
      var err: NSError?
      let r = WebosdevConnect(id, host, port, "prisoner", key, passphrase, hostFP, timeoutSec, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("exec") { (id: String, cmd: String, timeoutSec: Int) throws -> String in
      var err: NSError?
      let r = WebosdevExec(id, cmd, timeoutSec, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("luna") { (id: String, uri: String, payload: String, timeoutSec: Int) throws -> String in
      var err: NSError?
      let r = WebosdevLuna(id, uri, payload, timeoutSec, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("lunaWait") { (id: String, uri: String, payload: String, okRegex: String, timeoutSec: Int) throws -> String in
      try bg("webosdev.luna") {
        var err: NSError?
        let r = WebosdevLunaWait(id, uri, payload, okRegex, timeoutSec, &err)
        if let err = err { throw err }
        return (r as String?) ?? ""
      }
    }.runOnQueue(q)

    Function("lunaStatus") { (id: String) -> String in (WebosdevLunaStatus(id) as String?) ?? "" }

    AsyncFunction("put") { (id: String, localPath: String, remotePath: String) throws -> Bool in
      try bg("webosdev.upload") {
        var err: NSError?
        let ok = WebosdevPut(id, localPath, remotePath, &err)
        if let err = err { throw err }
        return ok
      }
    }.runOnQueue(q)

    Function("putProgress") { (id: String) -> String in (WebosdevPutProgress(id) as String?) ?? "" }

    AsyncFunction("readFileBase64") { (id: String, path: String, maxBytes: Int) throws -> String in
      var err: NSError?
      let r = WebosdevReadFileBase64(id, path, maxBytes, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("sha256File") { (localPath: String) throws -> String in
      var err: NSError?
      let r = WebosdevSha256File(localPath, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("disconnect") { (id: String) in WebosdevDisconnect(id) }.runOnQueue(q)
    Function("isConnected") { (id: String) -> Bool in WebosdevIsConnected(id) }
    // Remote (LG SSAP WebSocket, no Developer Mode needed)
    AsyncFunction("ssapConnect") { (id: String, host: String, clientKey: String, pairingType: String, timeoutSec: Int) throws -> String in
      var err: NSError?
      let r = WebosdevSsapConnect(id, host, clientKey, pairingType, timeoutSec, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("ssapRequest") { (id: String, uri: String, payload: String, timeoutSec: Int) throws -> String in
      var err: NSError?
      let r = WebosdevSsapRequest(id, uri, payload, timeoutSec, &err)
      if let err = err { throw err }
      return (r as String?) ?? ""
    }.runOnQueue(q)

    AsyncFunction("ssapPointer") { (id: String, msg: String) throws -> Bool in
      var err: NSError?
      let ok = WebosdevSsapPointer(id, msg, &err)
      if let err = err { throw err }
      return ok
    }.runOnQueue(ptrQ)

    Function("ssapPointerFire") { (id: String, msg: String) -> Bool in
      ptrLock.lock()
      if ptrPending >= 3 { ptrLock.unlock(); return false }
      ptrPending += 1
      ptrLock.unlock()
      ptrQ.async {
        var err: NSError?
        _ = WebosdevSsapPointer(id, msg, &err)
        ptrLock.lock()
        ptrPending -= 1
        if let err = err { ptrLastErr = err.localizedDescription }
        ptrLock.unlock()
      }
      return true
    }
    Function("ssapPointerTakeError") { () -> String in
      ptrLock.lock(); defer { ptrLock.unlock() }
      let e = ptrLastErr; ptrLastErr = ""; return e
    }

    // Sync and cheap: only adds to the native accumulator; a Go ticker sends at a steady rate.
    Function("ssapPtrAdd") { (id: String, dx: Double, dy: Double, sx: Double, sy: Double) in
      WebosdevSsapPtrAdd(id, dx, dy, sx, sy)
    }
    Function("ssapPtrError") { (id: String) -> String in
      return WebosdevSsapPtrError(id)
    }

    AsyncFunction("ssapSendPin") { (id: String, pin: String) throws -> Bool in
      var err: NSError?
      let ok = WebosdevSsapSendPin(id, pin, &err)
      if let err = err { throw err }
      return ok
    }.runOnQueue(q)

    AsyncFunction("ssapDisconnect") { (id: String) in WebosdevSsapDisconnect(id) }.runOnQueue(q)
    AsyncFunction("wake") { (mac: String, host: String) throws -> Int in
      var n: Int = 0
      var err: NSError?
      WebosdevWake(mac, host, &n, &err)
      if let err = err { throw err }
      return n
    }.runOnQueue(q)

    Function("ssapConnected") { (id: String) -> Bool in WebosdevSsapConnected(id) }
  }
}
