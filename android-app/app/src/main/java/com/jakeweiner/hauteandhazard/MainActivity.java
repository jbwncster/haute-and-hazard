package com.jakeweiner.hauteandhazard;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

public final class MainActivity extends Activity {
    private WebView gameView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(0xFF100A16);
        getWindow().setNavigationBarColor(0xFF09070D);

        gameView = new WebView(this);
        gameView.setBackgroundColor(0xFF0C0811);
        gameView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = gameView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        // The bridge is only available to the bundled, offline game. No other page may load.
        gameView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        gameView.addJavascriptInterface(
                new GameSave(getSharedPreferences("offline_game", MODE_PRIVATE)), "HHNativeSave");
        gameView.setWebChromeClient(new WebChromeClient());
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(0xFF0C0811);
        container.addView(gameView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 35) {
            container.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        // The game is a single offline page. Let Android handle Back and its system animation.
        setContentView(container);
        container.requestApplyInsets();
        gameView.loadUrl("file:///android_asset/www/index.html");
    }

    public static final class GameSave {
        private static final String KEY = "solo_run";
        private final SharedPreferences storage;

        GameSave(SharedPreferences storage) {
            this.storage = storage;
        }

        @JavascriptInterface
        public String read() {
            return storage.getString(KEY, null);
        }

        @JavascriptInterface
        public boolean write(String json) {
            return json != null && json.length() <= 1_048_576
                    && storage.edit().putString(KEY, json).commit();
        }

        @JavascriptInterface
        public boolean clear() {
            return storage.edit().remove(KEY).commit();
        }
    }

    @Override
    protected void onDestroy() {
        if (gameView != null) {
            gameView.removeJavascriptInterface("HHNativeSave");
            gameView.destroy();
            gameView = null;
        }
        super.onDestroy();
    }
}
