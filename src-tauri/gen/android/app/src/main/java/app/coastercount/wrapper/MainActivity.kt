package app.coastercount.wrapper

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private var webView: WebView? = null
  private var networkCallback: ConnectivityManager.NetworkCallback? = null

  // System bar heights in CSS px, for the page (see InsetsBridge).
  @Volatile private var insetTop = 0f
  @Volatile private var insetBottom = 0f

  // Recap a notification asked to open ("day"/"year"), until the page takes it.
  @Volatile private var launchRecap: String? = null

  // The WebView takes prefers-color-scheme from the activity's theme, which
  // is set up from the base context, so the saved mode goes in here.
  override fun attachBaseContext(newBase: android.content.Context) {
    applyNightMode(newBase.getSharedPreferences("ccw", MODE_PRIVATE).getString("mode", "system") ?: "system")
    super.attachBaseContext(newBase)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    takeRecapExtra(intent)
  }

  private fun prefs() = getSharedPreferences("ccw", MODE_PRIVATE)

  // Appearance (inject/features/35-appearance.js): light/dark goes through
  // the app's night mode, which is what the WebView's prefers-color-scheme
  // follows, so all of the CSS's dark rules keep working. The colour theme is
  // only a name the page reads at document start (core.js), so it applies
  // before the first paint on every page and every language subdomain.
  private fun applyNightMode(mode: String) {
    AppCompatDelegate.setDefaultNightMode(
      when (mode) {
        "light" -> AppCompatDelegate.MODE_NIGHT_NO
        "dark" -> AppCompatDelegate.MODE_NIGHT_YES
        else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
      }
    )
  }

  // Notification tapped while the app was already running (singleTask).
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    if (takeRecapExtra(intent)) {
      webView?.post { webView?.evaluateJavascript("window.CCW && CCW.recap && CCW.recap.checkLaunch()", null) }
    }
  }

  private fun takeRecapExtra(intent: Intent?): Boolean {
    val kind = intent?.getStringExtra(RecapNotifications.EXTRA_RECAP) ?: return false
    intent.removeExtra(RecapNotifications.EXTRA_RECAP)
    if (kind !in RecapNotifications.KINDS) return false
    launchRecap = kind
    return true
  }

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    watchNetwork()
    watchInsets(webView)
  }

  // `window.CCWNative` for the injected page scripts.
  //  - top()/bottom(): system bar heights in CSS px. Edge-to-edge draws the
  //    page under the status and gesture bars; newer WebViews report them as
  //    CSS env(safe-area-inset-*), older ones say 0 and the header ends up
  //    under the clock. inject/core.js turns these into --ccw-native-sat/-sab.
  //  - scheduleRecap/cancelRecap/takeLaunchRecap: recap notifications
  //    (RecapNotifications.kt, inject/features/45-recap.js).
  //  - mode/theme/setAppearance: light/dark and colour theme.
  //  - saveImage/shareImage: recap images.
  // Every frame can see a JavascriptInterface, so keep each call narrow:
  // fixed notification kinds, fixed save folder, PNG bytes only.
  inner class NativeBridge {
    @JavascriptInterface fun top(): Float = insetTop
    @JavascriptInterface fun bottom(): Float = insetBottom

    @JavascriptInterface fun scheduleRecap(kind: String, atMillis: Double, title: String, text: String) {
      RecapNotifications.schedule(applicationContext, kind, atMillis.toLong(), title, text)
      runOnUiThread { askForNotifications() }
    }

    @JavascriptInterface fun cancelRecap(kind: String) {
      RecapNotifications.cancel(applicationContext, kind)
    }

    @JavascriptInterface fun mode(): String = prefs().getString("mode", "system") ?: "system"
    @JavascriptInterface fun theme(): String = prefs().getString("theme", "classic") ?: "classic"

    @JavascriptInterface fun setAppearance(mode: String, theme: String) {
      if (mode !in setOf("system", "light", "dark")) return
      if (!Regex("^[a-z]{1,16}$").matches(theme)) return
      val modeChanged = mode != mode()
      prefs().edit().putString("mode", mode).putString("theme", theme).apply()
      // The theme can't change under a running activity (it handles uiMode
      // itself), so start it again; the page reloads where it was.
      if (modeChanged) runOnUiThread {
        android.webkit.CookieManager.getInstance().flush()
        applyNightMode(mode)
        recreate()
      }
    }

    // Recap images (PNG as base64 from a canvas). Save: into Pictures/
    // Coaster-Count via MediaStore (Android 10+; no permission needed).
    // Share: Android's share sheet, from the app's cache via FileProvider.
    @JavascriptInterface fun saveImage(base64: String, name: String): Boolean {
      val bytes = decodePng(base64) ?: return false
      if (android.os.Build.VERSION.SDK_INT < 29) return false
      return try {
        val values = android.content.ContentValues().apply {
          put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, safeName(name))
          put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/png")
          put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Coaster-Count")
        }
        val uri = contentResolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
        contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
        true
      } catch (e: Exception) {
        false
      }
    }

    @JavascriptInterface fun shareImage(base64: String, name: String): Boolean {
      val bytes = decodePng(base64) ?: return false
      return try {
        val dir = java.io.File(cacheDir, "share").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val file = java.io.File(dir, safeName(name))
        file.writeBytes(bytes)
        val uri = androidx.core.content.FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", file)
        val send = Intent(Intent.ACTION_SEND).setType("image/png")
          .putExtra(Intent.EXTRA_STREAM, uri)
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = android.content.ClipData.newRawUri(null, uri) // preview in the sheet
        runOnUiThread { startActivity(Intent.createChooser(send, null)) }
        true
      } catch (e: Exception) {
        false
      }
    }

    // Setup wizard (inject/features/36-setup.js): permission state and
    // requests for the two permissions the app declares, and one-off flags.
    @JavascriptInterface fun permission(kind: String): String {
      val perms = permsFor(kind) ?: return "none"
      if (perms.isEmpty()) return "granted" // not needed on this Android version
      return if (perms.any { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) "granted" else "ask"
    }

    @JavascriptInterface fun requestPermission(kind: String) {
      val perms = permsFor(kind) ?: return
      val code = if (kind == "notifications") REQ_NOTIFY else REQ_LOCATION
      if (kind == "notifications") prefs().edit().putBoolean("asked_notifications", true).apply()
      runOnUiThread {
        if (perms.isEmpty()) reportPermission(kind, true) else requestPermissions(perms, code)
      }
    }

    @JavascriptInterface fun flag(name: String): Boolean =
      FLAG.matches(name) && prefs().getBoolean("flag_$name", false)

    @JavascriptInterface fun setFlag(name: String, on: Boolean) {
      if (FLAG.matches(name)) prefs().edit().putBoolean("flag_$name", on).apply()
    }

    @JavascriptInterface fun takeLaunchRecap(): String {
      val kind = launchRecap ?: return ""
      launchRecap = null
      return kind
    }
  }

  private fun permsFor(kind: String): Array<String>? = when (kind) {
    "notifications" -> if (android.os.Build.VERSION.SDK_INT >= 33) arrayOf(Manifest.permission.POST_NOTIFICATIONS) else emptyArray()
    "location" -> arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
    else -> null
  }

  private fun reportPermission(kind: String, granted: Boolean) {
    webView?.post {
      webView?.evaluateJavascript("window.CCW && CCW.onPermission && CCW.onPermission('$kind', $granted)", null)
    }
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    val kind = when (requestCode) { REQ_NOTIFY -> "notifications"; REQ_LOCATION -> "location"; else -> return }
    reportPermission(kind, grantResults.any { it == PackageManager.PERMISSION_GRANTED })
  }

  companion object {
    private const val REQ_NOTIFY = 21
    private const val REQ_LOCATION = 22
    private val FLAG = Regex("^[a-z_]{1,32}$")
  }

  // Android 13+ needs the user's OK to post notifications. Asked the first
  // time a recap gets scheduled (so it comes with a reason), and only once.
  private fun askForNotifications() {
    if (android.os.Build.VERSION.SDK_INT < 33) return
    if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return
    val prefs = getSharedPreferences("ccw", MODE_PRIVATE)
    if (prefs.getBoolean("asked_notifications", false)) return
    prefs.edit().putBoolean("asked_notifications", true).apply()
    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7)
  }

  private fun decodePng(base64: String): ByteArray? {
    if (base64.length > 24_000_000) return null
    val bytes = try { android.util.Base64.decode(base64, android.util.Base64.DEFAULT) } catch (e: Exception) { return null }
    val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47)
    return if (bytes.size > 8 && bytes.copyOfRange(0, 4).contentEquals(png)) bytes else null
  }

  private fun safeName(name: String): String {
    val base = name.replace(Regex("[^A-Za-z0-9_-]"), "").take(48).ifEmpty { "recap" }
    return "$base.png"
  }

  private fun watchInsets(webView: WebView) {
    webView.addJavascriptInterface(NativeBridge(), "CCWNative")
    ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val density = resources.displayMetrics.density
      val top = bars.top / density
      val bottom = bars.bottom / density
      if (top != insetTop || bottom != insetBottom) {
        insetTop = top
        insetBottom = bottom
        view.post { webView.evaluateJavascript("window.CCW && CCW.applyInsets && CCW.applyInsets()", null) }
      }
      ViewCompat.onApplyWindowInsets(view, insets)
    }
    ViewCompat.requestApplyInsets(webView)
  }

  // Android's WebView doesn't track connectivity on its own: navigator.onLine
  // stays true and the page never gets "offline"/"online" events unless the
  // app reports changes. inject/core.js (offline banner) and
  // features/90-offline-links.js rely on those events.
  private fun watchNetwork() {
    val cm = getSystemService(ConnectivityManager::class.java) ?: return
    fun report(available: Boolean) = runOnUiThread { webView?.setNetworkAvailable(available) }
    fun current(): Boolean {
      val caps = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) } ?: return false
      return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }
    val callback = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) = report(true)
      // Default network gone; if another takes over, onAvailable follows.
      // (Asking for activeNetwork here can still return the lost one.)
      override fun onLost(network: Network) = report(false)
      override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) =
        report(caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET))
    }
    try {
      cm.registerDefaultNetworkCallback(callback)
      networkCallback = callback
    } catch (e: Exception) {
      // Missing ACCESS_NETWORK_STATE or a platform quirk: keep WebView's default.
    }
    report(current())
  }

  // The manifest handles uiMode itself (no activity restart), so switching
  // dark mode while the app is open wouldn't update the status/navigation bar
  // icons. Re-apply edge-to-edge: it picks light or dark icons for the new
  // mode.
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    enableEdgeToEdge()
  }

  // WebView writes cookies to disk only every so often. Flush when the app
  // leaves the foreground so the site's login cookie survives Android
  // killing the app in the background.
  override fun onPause() {
    CookieManager.getInstance().flush()
    super.onPause()
  }

  override fun onDestroy() {
    networkCallback?.let {
      try { getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(it) } catch (e: Exception) {}
    }
    networkCallback = null
    webView = null
    super.onDestroy()
  }
}
