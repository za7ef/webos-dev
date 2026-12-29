package expo.modules.webosssh

import android.content.Context
import android.net.wifi.WifiManager
import com.za7ef.webosdev.Webosdev
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Android bridge to the same Go engine as iOS (gomobile .aar). AsyncFunctions run on Expo's
// background pool, so an upload never blocks the progress calls the UI polls meanwhile.
class WebosSshModule : Module() {
  private val ctx: Context get() = appContext.reactContext ?: throw IllegalStateException("no context")

  override fun definition() = ModuleDefinition {
    Name("WebosSsh")

    AsyncFunction("fetchKey") { host: String, passphrase: String, timeoutSec: Int -> Webosdev.fetchKey(host, passphrase, timeoutSec.toLong()) }
    AsyncFunction("keyFingerprint") { key: String, passphrase: String -> Webosdev.keyFingerprint(key, passphrase) }
    AsyncFunction("connect") { id: String, host: String, port: Int, key: String, passphrase: String, hostFP: String, timeoutSec: Int ->
      Webosdev.connect(id, host, port.toLong(), "prisoner", key, passphrase, hostFP, timeoutSec.toLong())
    }
    AsyncFunction("exec") { id: String, cmd: String, timeoutSec: Int -> Webosdev.exec(id, cmd, timeoutSec.toLong()) }
    AsyncFunction("luna") { id: String, uri: String, payload: String, timeoutSec: Int -> Webosdev.luna(id, uri, payload, timeoutSec.toLong()) }
    AsyncFunction("lunaWait") { id: String, uri: String, payload: String, okRegex: String, timeoutSec: Int ->
      Webosdev.lunaWait(id, uri, payload, okRegex, timeoutSec.toLong())
    }
    Function("lunaStatus") { id: String -> Webosdev.lunaStatus(id) }
    AsyncFunction("put") { id: String, localPath: String, remotePath: String ->
      Webosdev.put(id, localPath.removePrefix("file://"), remotePath); true
    }
    Function("putProgress") { id: String -> Webosdev.putProgress(id) }
    AsyncFunction("readFileBase64") { id: String, path: String, maxBytes: Int -> Webosdev.readFileBase64(id, path, maxBytes.toLong()) }
    AsyncFunction("sha256File") { localPath: String -> Webosdev.sha256File(localPath.removePrefix("file://")) }
    AsyncFunction("disconnect") { id: String -> Webosdev.disconnect(id) }
    Function("isConnected") { id: String -> Webosdev.isConnected(id) }

    AsyncFunction("ssapConnect") { id: String, host: String, clientKey: String, pairingType: String, timeoutSec: Int ->
      Webosdev.ssapConnect(id, host, clientKey, pairingType, timeoutSec.toLong())
    }
    AsyncFunction("ssapRequest") { id: String, uri: String, payload: String, timeoutSec: Int -> Webosdev.ssapRequest(id, uri, payload, timeoutSec.toLong()) }
    AsyncFunction("ssapPointer") { id: String, msg: String -> Webosdev.ssapPointer(id, msg); true }
    // Sync and cheap: adds to the native accumulator; a Go ticker sends at a steady rate.
    Function("ssapPtrAdd") { id: String, dx: Double, dy: Double, sx: Double, sy: Double -> Webosdev.ssapPtrAdd(id, dx, dy, sx, sy) }
    Function("ssapPtrError") { id: String -> Webosdev.ssapPtrError(id) }
    AsyncFunction("ssapSendPin") { id: String, pin: String -> Webosdev.ssapSendPin(id, pin); true }
    AsyncFunction("ssapDisconnect") { id: String -> Webosdev.ssapDisconnect(id) }
    Function("ssapConnected") { id: String -> Webosdev.ssapConnected(id) }

    // Some Wi-Fi drivers drop broadcast frames unless a multicast lock is held while sending.
    AsyncFunction("wake") { mac: String, host: String ->
      val wifi = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
      val lock = wifi?.createMulticastLock("webosdev-wol")?.apply { setReferenceCounted(false); acquire() }
      try { Webosdev.wake(mac, host) } finally { lock?.release() }
    }
  }
}
