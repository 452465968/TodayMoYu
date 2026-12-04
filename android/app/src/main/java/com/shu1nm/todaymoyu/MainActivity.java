package com.shu1nm.todaymoyu;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** 今天摸了吗 · Android WebView 壳
 *  界面与算法都在 assets/app 里（与桌面版同源），原生层只提供容器与持久化兜底。 */
public class MainActivity extends Activity {
    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#F5F5F7"));
        getWindow().setNavigationBarColor(Color.parseColor("#F5F5F7"));
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(decor.getSystemUiVisibility()
                | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.addJavascriptInterface(new JsStore(this), "MoyuStore");
        web.setWebViewClient(new WebViewClient());
        setContentView(web);
        web.loadUrl("file:///android_asset/app/index.html");
    }

    @Override
    public void onBackPressed() {
        // 单页应用没有多页历史，直接退出，避免返回键让用户卡在空白页
        super.onBackPressed();
    }

    /** file:// 场景下 localStorage 不可用时的持久化兜底。 */
    public static class JsStore {
        private final SharedPreferences prefs;

        JsStore(Context ctx) {
            prefs = ctx.getSharedPreferences("moyu_web", Context.MODE_PRIVATE);
        }

        @JavascriptInterface
        public String get(String key) {
            return prefs.getString(key, null);
        }

        @JavascriptInterface
        public void set(String key, String value) {
            prefs.edit().putString(key, value).apply();
        }

        @JavascriptInterface
        public void remove(String key) {
            prefs.edit().remove(key).apply();
        }

        @JavascriptInterface
        public void clear() {
            prefs.edit().clear().apply();
        }
    }
}
