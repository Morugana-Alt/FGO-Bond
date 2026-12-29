package io.github.moruganaalt.fgobond;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.util.Log;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.TextView;
import com.chaquo.python.PyObject;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final int ACCOUNT = 1, SCREENSHOT = 2, EXPORT = 3;
    private static final ExecutorService jobs = Executors.newSingleThreadExecutor();
    private static volatile PyObject mobile;
    private WebView web;
    private ValueCallback<Uri[]> accountFile;
    private int pendingId;
    private String selection;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        TextView loading = new TextView(this);
        loading.setBackgroundColor(Color.BLACK);
        loading.setTextColor(Color.WHITE);
        loading.setGravity(android.view.Gravity.CENTER);
        loading.setText("羁绊助手");
        loading.setTextSize(24);
        setContentView(loading);
        jobs.execute(() -> {
            try {
                if (mobile == null) {
                    if (!Python.isStarted()) Python.start(new AndroidPlatform(getApplicationContext()));
                    PyObject module = Python.getInstance().getModule("mobile");
                    module.callAttr("init", getFilesDir().getPath(), getApplicationInfo().sourceDir);
                    mobile = module;
                }
                runOnUiThread(() -> { if (!isDestroyed() && !isFinishing()) open(); });
            } catch (RuntimeException e) {
                Log.e("Bond", "Startup failed", e);
                runOnUiThread(() -> loading.setText("无法加载应用资料，请检查可用空间后重试"));
            }
        });
    }

    // Only our packaged JS runs. Assets blocks external requests and navigation;
    // the page policy also forbids subframes, objects and inline scripts.
    @android.annotation.SuppressLint("SetJavaScriptEnabled")
    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.BLACK);
        frame.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::onBackPressed);
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        web.setWebViewClient(new Assets());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                if (accountFile != null || selection != null) return false;
                accountFile = callback;
                choose(ACCOUNT, "*/*");
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "BondAndroid");
        setContentView(frame);
        web.loadUrl(ORIGIN);
        web.postDelayed(() -> {
            if (web != null) web.evaluateJavascript(
                    "var root=document.getElementById('app'); if(root&&!root.firstChild)"
                    + "root.textContent='界面未能启动，请更新 Android 系统 WebView 后重试。'", null);
        }, 8000);
    }

    // Serve only the bundled application and the catalog's verified previews.
    private final class Assets extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            return !ORIGIN.equals(req.getUrl().toString());
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            String url = req.getUrl().toString();
            if (url.startsWith(ORIGIN) && "GET".equals(req.getMethod())) {
                String path = req.getUrl().getPath().substring(1);
                if (path.isEmpty()) path = "index.html";
                try {
                    String mime;
                    InputStream content;
                    if (path.matches("(img|classes)/[a-zA-Z0-9_-]+\\.png")
                            || path.equals("state") || path.equals("catalog.json") || path.equals("sync-status")) {
                        PyObject data = mobile.callAttr("resource", path);
                        if (data == null) return missing();
                        content = new ByteArrayInputStream(data.toJava(byte[].class));
                        mime = path.endsWith(".png") ? "image/png" : "application/json";
                    } else if (path.matches("(core/)?[a-zA-Z0-9_-]+\\.(js|css|html|svg)")) {
                        content = getAssets().open("web/" + path);
                        mime = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css")
                                ? "text/css" : path.endsWith(".svg") ? "image/svg+xml" : "text/html";
                    } else return missing();
                    HashMap<String,String> headers = new HashMap<>();
                    headers.put("Cache-Control", "no-store");
                    headers.put("X-Content-Type-Options", "nosniff");
                    headers.put("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; "
                            + "worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; base-uri 'none'");
                    return new WebResourceResponse(mime, mime.equals("image/png") ? null : "UTF-8",
                            200, "OK", headers, content);
                } catch (Exception e) {
                    Log.w("Bond", "Cannot load application resource", e);
                }
            }
            return missing();
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
        }
    }

    private final class Bridge {
        @JavascriptInterface public void send(int id, String action, String body) {
            if ("party".equals(action) || "result".equals(action) || "chaldea".equals(action)) {
                runOnUiThread(() -> {
                    if (isDestroyed() || accountFile != null || selection != null) {
                        reply(id, "{\"error\":\"请先完成文件选择\"}");
                        return;
                    }
                    pendingId = id;
                    boolean export = action.equals("chaldea");
                    selection = export ? body : action;
                    choose(export ? EXPORT : SCREENSHOT, export ? "application/json" : "image/*");
                });
                return;
            }
            jobs.execute(() -> {
                try {
                    reply(id, mobile.callAttr("request", action, body).toString());
                } catch (RuntimeException e) {
                    reply(id, "{\"error\":\"操作失败，请检查存储空间\"}");
                }
            });
        }
    }

    private void reply(int id, String json) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript("window.bondReply(" + id + "," + JSONObject.quote(json) + ")", null);
        });
    }

    private void choose(int code, String type) {
        Intent intent = new Intent(code == EXPORT ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType(type);
        if (code == EXPORT) intent.putExtra(Intent.EXTRA_TITLE, "topLogin-Chaldea.json");
        try {
            startActivityForResult(intent, code);
        } catch (android.content.ActivityNotFoundException e) {
            onActivityResult(code, RESULT_CANCELED, null);
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        boolean valid = uri != null && "content".equals(uri.getScheme());
        if (code == ACCOUNT && accountFile != null) {
            accountFile.onReceiveValue(valid ? new Uri[]{uri} : null);
            accountFile = null;
        } else if ((code == SCREENSHOT || code == EXPORT) && selection != null) {
            final int id = pendingId;
            final String value = selection;
            selection = null;
            if (!valid) {
                reply(id, "{\"cancelled\":true}");
                return;
            }
            jobs.execute(() -> {
                try {
                    if (code == SCREENSHOT) {
                        try (ParcelFileDescriptor file = getContentResolver().openFileDescriptor(uri, "r")) {
                            reply(id, mobile.callAttr("recognize", value, file.getFd()).toString());
                        }
                    } else {
                        try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                            out.write(value.getBytes(StandardCharsets.UTF_8));
                        }
                        reply(id, "{}");
                    }
                } catch (Exception e) {
                    Log.w("Bond", "Document operation failed", e);
                    reply(id, "{\"error\":\"无法处理所选文件，请检查格式或文件权限\"}");
                }
            });
        }
    }

    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.bondBack && window.bondBack()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override protected void onDestroy() {
        if (accountFile != null) accountFile.onReceiveValue(null);
        if (web != null) {
            web.removeJavascriptInterface("BondAndroid");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
