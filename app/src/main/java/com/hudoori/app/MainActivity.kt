package com.hudoori.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.Toast
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import java.io.File

class MainActivity : Activity() {
  private lateinit var web: WebView

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    web = WebView(this)
    web.setBackgroundColor(if (isDark()) Color.parseColor("#04161d") else Color.parseColor("#e9f4f7"))
    web.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      databaseEnabled = true
      allowFileAccess = false
      allowContentAccess = false
      setSupportZoom(false)
      builtInZoomControls = false
      displayZoomControls = false
      textZoom = 100
      mediaPlaybackRequiresUserGesture = false
      cacheMode = WebSettings.LOAD_DEFAULT
    }

    web.addJavascriptInterface(WebBridge(), "HudooriAndroid")

    val assets = WebViewAssetLoader.Builder()
      .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
      .build()

    web.webViewClient = object : WebViewClientCompat() {
      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
        assets.shouldInterceptRequest(request.url)

      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val url = request.url
        if (url.host == "appassets.androidplatform.net") return false
        return try {
          startActivity(Intent(Intent.ACTION_VIEW, url))
          true
        } catch (_: Exception) {
          true
        }
      }
    }

    setContentView(web)
    if (savedInstanceState == null) {
      web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    } else {
      web.restoreState(savedInstanceState)
    }
  }

  private fun isDark(): Boolean =
    (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

  private inner class WebBridge {
    @JavascriptInterface
    fun saveBase64(name: String, mime: String, base64: String): String {
      return try {
        val bytes = Base64.decode(base64, Base64.NO_WRAP)
        val safeName = name.replace(Regex("[^A-Za-z0-9._-]"), "_")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val resolver = contentResolver
          val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, safeName)
            put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Hudoori")
            put(MediaStore.Downloads.IS_PENDING, 1)
          }
          val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: return "err:insert"
          resolver.openOutputStream(uri)?.use { it.write(bytes) }
          values.clear()
          values.put(MediaStore.Downloads.IS_PENDING, 0)
          resolver.update(uri, values, null, null)
        } else {
          val dir = File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Hudoori")
          dir.mkdirs()
          File(dir, safeName).writeBytes(bytes)
        }
        runOnUiThread {
          Toast.makeText(this@MainActivity, "تم حفظ الملف في التنزيلات/Hudoori: $safeName", Toast.LENGTH_LONG).show()
        }
        "ok"
      } catch (e: Exception) {
        "err:" + (e.message ?: e.javaClass.simpleName)
      }
    }
  }

  @Suppress("DEPRECATION")
  override fun onBackPressed() {
    web.evaluateJavascript(
      "(function(){var c=document.querySelector('#shClose');if(c){c.click();return true;}var t=document.querySelector('#tabbar .tab.on');if(t&&t.dataset.tab!=='home'){var h=document.querySelector('#tabbar .tab[data-tab=home]');if(h){h.click();return true;}}return false;})()"
    ) { result ->
      if (result != "true") {
        if (web.canGoBack()) web.goBack() else finish()
      }
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    web.saveState(outState)
  }

  override fun onPause() {
    web.onPause()
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    web.onResume()
  }

  override fun onDestroy() {
    web.destroy()
    super.onDestroy()
  }
}
