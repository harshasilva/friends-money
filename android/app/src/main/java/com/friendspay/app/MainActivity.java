package com.friendspay.app;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.view.Gravity;
import android.graphics.Color;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Button;

public class MainActivity extends Activity {
  private WebView web;
  private LinearLayout root;
  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER); root.setPadding(40, 40, 40, 40); root.setBackgroundColor(Color.rgb(11,14,20));
    web = new WebView(this);
    web.setWebViewClient(new WebViewClient() {
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { showOffline(); }
    });
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true); s.setBuiltInZoomControls(false); s.setDisplayZoomControls(false); s.setLoadWithOverviewMode(false); s.setUseWideViewPort(true); s.setTextZoom(100);
    root.addView(web, new LinearLayout.LayoutParams(-1, -1)); setContentView(root); web.loadUrl("http://127.0.0.1:3000/");
  }
  private void showOffline() { root.removeAllViews(); TextView t = new TextView(this); t.setText("FriendsPay\n\nConnect the USB cable and start the FriendsPay server on your computer."); t.setTextColor(Color.WHITE); t.setTextSize(18); t.setGravity(Gravity.CENTER); root.addView(t, new LinearLayout.LayoutParams(-1, -2)); Button b = new Button(this); b.setText("Retry"); b.setOnClickListener(v -> { root.removeAllViews(); root.addView(web, new LinearLayout.LayoutParams(-1, -1)); web.loadUrl("http://127.0.0.1:3000/"); }); root.addView(b, new LinearLayout.LayoutParams(-1, -2)); }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
