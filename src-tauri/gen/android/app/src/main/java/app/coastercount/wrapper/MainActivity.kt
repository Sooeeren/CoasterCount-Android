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

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    takeRecapExtra(intent)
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
  // Every frame can see a JavascriptInterface, so nothing here can do more
  // than post one of the app's two recap notifications.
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

    @JavascriptInterface fun takeLaunchRecap(): String {
      val kind = launchRecap ?: return ""
      launchRecap = null
      return kind
    }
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
