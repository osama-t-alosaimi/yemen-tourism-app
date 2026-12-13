package com.yementourism.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Yemen Tourism — the web app bundled inside the APK.
 * Pages are served from assets under a virtual https origin so that
 * fetch(), localStorage and media seeking behave like the hosted site,
 * while landmarks, hotels and narration work with no connection.
 */
public class MainActivity extends Activity {

    private static final String ORIGIN_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + ORIGIN_HOST + "/assets/index.html";

    private WebView webView;
    private final Map<String, Long> assetSizes = new HashMap<>();
    private OtaUpdater ota;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        loadAssetSizes();
        ota = new OtaUpdater(getFilesDir());
        ota.validateStored(); // corrupt OTA copy -> bundled app serves
        startOtaCheck();

        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(false);
        settings.setSupportZoom(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setGeolocationEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " YemenTourismApp/1.0");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(
                    String origin, GeolocationPermissions.Callback callback) {
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                        == PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin, true, false);
                } else {
                    requestPermissions(new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
                    callback.invoke(origin, true, false);
                }
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (ORIGIN_HOST.equals(uri.getHost())) {
                    return serveAsset(uri.getPath(), request);
                }
                return null; // remote photos/APIs load normally when online
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if (ORIGIN_HOST.equals(uri.getHost())) {
                    return false; // internal navigation stays in the app
                }
                if ("http".equals(scheme) || "https".equals(scheme)
                        || "tel".equals(scheme) || "mailto".equals(scheme)
                        || "whatsapp".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                        // No handler installed; stay in the app.
                    }
                    return true;
                }
                return false;
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
    }

    /** Background OTA check; a verified update serves from next launch. */
    private void startOtaCheck() {
        final int bundled = bundledOtaVersion();
        new Thread(new Runnable() {
            @Override public void run() {
                int installed = ota.checkAndInstall(bundled);
                if (installed > 0) {
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            android.widget.Toast.makeText(
                                    MainActivity.this,
                                    "وصل تحديث جديد ✅ سيعمل عند فتح التطبيق التالي",
                                    android.widget.Toast.LENGTH_LONG).show();
                        }
                    });
                }
            }
        }, "ota-check").start();
    }

    private int bundledOtaVersion() {
        try (InputStream in = getAssets().open("update.json")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new JSONObject(out.toString("UTF-8")).optInt("version", 0);
        } catch (Exception e) {
            return 0;
        }
    }

    private void loadAssetSizes() {
        try (InputStream in = getAssets().open("asset-sizes.json")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            JSONObject json = new JSONObject(out.toString("UTF-8"));
            java.util.Iterator<String> keys = json.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                assetSizes.put(key, json.getLong(key));
            }
        } catch (Exception ignored) {
            // Sizes only help media range requests; absence is non-fatal.
        }
    }

    private WebResourceResponse serveAsset(String path, WebResourceRequest request) {
        if (path == null || !path.startsWith("/assets/")) return null;
        String assetPath = path.substring("/assets/".length());
        if (assetPath.isEmpty() || assetPath.contains("..")) return null;
        try {
            File otaFile = ota != null ? ota.resolve(assetPath) : null;
            InputStream in = otaFile != null
                    ? new FileInputStream(otaFile)
                    : getAssets().open(assetPath);
            String mime = mimeType(assetPath);
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            // Interface/content must revalidate so an OTA swap takes effect
            // next launch; only bundled narration is immutable.
            headers.put("Cache-Control", assetPath.startsWith("audio/")
                    ? "public, max-age=31536000" : "no-cache");

            String range = request.getRequestHeaders() != null
                    ? request.getRequestHeaders().get("Range") : null;
            Long total = otaFile != null ? otaFile.length()
                    : assetSizes.get(assetPath);
            if (range != null && range.startsWith("bytes=") && total != null) {
                String spec = range.substring(6).split(",")[0].trim();
                String[] parts = spec.split("-", -1);
                long start = parts[0].isEmpty() ? 0 : Long.parseLong(parts[0]);
                long end = (parts.length > 1 && !parts[1].isEmpty())
                        ? Math.min(Long.parseLong(parts[1]), total - 1) : total - 1;
                if (start > end || start >= total) {
                    in.close();
                    headers.put("Content-Range", "bytes */" + total);
                    return new WebResourceResponse(mime, null, 416,
                            "Range Not Satisfiable", headers,
                            new java.io.ByteArrayInputStream(new byte[0]));
                }
                skipFully(in, start);
                InputStream limited = new LimitedInputStream(in, end - start + 1);
                headers.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
                headers.put("Content-Length", String.valueOf(end - start + 1));
                headers.put("Accept-Ranges", "bytes");
                return new WebResourceResponse(mime, null, 206,
                        "Partial Content", headers, limited);
            }
            if (total != null) headers.put("Content-Length", String.valueOf(total));
            headers.put("Accept-Ranges", "bytes");
            String encoding = (mime.startsWith("text/") || mime.contains("json")
                    || mime.contains("javascript")) ? "UTF-8" : null;
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, in);
        } catch (FileNotFoundException e) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    new HashMap<>(),
                    new java.io.ByteArrayInputStream(new byte[0]));
        } catch (Exception e) {
            return null;
        }
    }

    private static void skipFully(InputStream in, long bytes) throws IOException {
        long remaining = bytes;
        while (remaining > 0) {
            long skipped = in.skip(remaining);
            if (skipped <= 0) {
                if (in.read() < 0) break;
                skipped = 1;
            }
            remaining -= skipped;
        }
    }

    private static String mimeType(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".m4a") || p.endsWith(".aac")) return "audio/mp4";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private static final class LimitedInputStream extends InputStream {
        private final InputStream in;
        private long remaining;

        LimitedInputStream(InputStream in, long limit) {
            this.in = in;
            this.remaining = limit;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) return -1;
            int b = in.read();
            if (b >= 0) remaining--;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (remaining <= 0) return -1;
            int n = in.read(b, off, (int) Math.min(len, remaining));
            if (n > 0) remaining -= n;
            return n;
        }

        @Override
        public void close() throws IOException {
            in.close();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
