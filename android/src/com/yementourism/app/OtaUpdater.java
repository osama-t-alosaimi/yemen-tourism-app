package com.yementourism.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.regex.Pattern;

/**
 * Over-the-air update of the web interface and content.
 *
 * On launch (background thread) the app fetches update.json from the
 * jsDelivr mirror of the GitHub repo. If its version is newer than both
 * the bundled copy and the stored OTA copy, every listed file is
 * downloaded into a staging folder and verified against its SHA-256.
 * Only a fully verified set is swapped in (atomic rename) and served
 * from the next launch. Any failure leaves the previous/bundled copy
 * untouched. User data (localStorage, same origin) is never touched.
 */
public final class OtaUpdater {

    public static final String MIRROR_BASE =
            "https://cdn.jsdelivr.net/gh/osama-t-alosaimi/yemen-tourism-app@main/";

    private static final Pattern SAFE_PATH =
            Pattern.compile("^[A-Za-z0-9._/-]+$");
    private static final long MAX_FILE_BYTES = 20L * 1024 * 1024;
    private static final long MAX_TOTAL_BYTES = 40L * 1024 * 1024;

    private final File otaDir;
    private final String mirrorBase;

    public OtaUpdater(File filesDir) {
        this(filesDir, MIRROR_BASE);
    }

    public OtaUpdater(File filesDir, String mirrorBase) {
        this.otaDir = new File(filesDir, "ota");
        this.mirrorBase = mirrorBase.endsWith("/") ? mirrorBase : mirrorBase + "/";
    }

    public File currentDir() {
        return new File(otaDir, "current");
    }

    /** Version of the stored OTA copy, or 0 when absent/incomplete. */
    public int storedVersion() {
        File marker = new File(currentDir(), ".complete");
        File index = new File(currentDir(), "index.html");
        if (!marker.isFile() || !index.isFile()) return 0;
        try {
            String text = new String(readAll(new FileInputStream(marker)), "UTF-8").trim();
            return Integer.parseInt(text);
        } catch (Exception e) {
            return 0;
        }
    }

    /** Drop a corrupt/incomplete stored copy so the bundled app serves. */
    public void validateStored() {
        if (currentDir().exists() && storedVersion() == 0) {
            deleteTree(currentDir());
        }
    }

    /** File to serve for an asset path: OTA copy first, else null (bundled). */
    public File resolve(String assetPath) {
        if (storedVersion() == 0) return null;
        File f = new File(currentDir(), assetPath);
        return f.isFile() ? f : null;
    }

    /**
     * Fetch and, if newer and fully verified, install an update.
     * Returns the installed version, or 0 when nothing changed.
     * Never throws: every failure keeps the working copy.
     */
    public int checkAndInstall(int bundledVersion) {
        try {
            String manifestUrl = mirrorBase + "update.json"
                    + (mirrorBase.startsWith("http")
                            ? "?t=" + System.currentTimeMillis() : "");
            JSONObject manifest = new JSONObject(
                    new String(fetch(manifestUrl, 1024 * 1024), "UTF-8"));
            int version = manifest.optInt("version", 0);
            int current = Math.max(bundledVersion, storedVersion());
            if (version <= current) return 0;
            JSONArray files = manifest.optJSONArray("files");
            if (files == null || files.length() == 0) return 0;

            File staging = new File(otaDir, "staging-" + version);
            deleteTree(staging);
            if (!staging.mkdirs()) return 0;

            long total = 0;
            for (int i = 0; i < files.length(); i++) {
                JSONObject entry = files.getJSONObject(i);
                String path = entry.optString("path", "");
                String sha = entry.optString("sha256", "");
                long bytes = entry.optLong("bytes", -1);
                if (!isSafePath(path) || sha.length() != 64
                        || bytes < 0 || bytes > MAX_FILE_BYTES) {
                    deleteTree(staging);
                    return 0;
                }
                total += bytes;
                if (total > MAX_TOTAL_BYTES) {
                    deleteTree(staging);
                    return 0;
                }
                byte[] data = fetch(mirrorBase + path, MAX_FILE_BYTES);
                if (data.length != bytes || !sha256Hex(data).equalsIgnoreCase(sha)) {
                    deleteTree(staging); // corrupt file: abort, keep working copy
                    return 0;
                }
                File out = new File(staging, path);
                File parent = out.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) {
                    deleteTree(staging);
                    return 0;
                }
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(data);
                }
            }
            if (!new File(staging, "index.html").isFile()) {
                deleteTree(staging);
                return 0;
            }
            try (FileOutputStream fos =
                         new FileOutputStream(new File(staging, ".complete"))) {
                fos.write(String.valueOf(version).getBytes("UTF-8"));
            }

            // Atomic swap: current -> previous, staging -> current.
            File previous = new File(otaDir, "previous");
            deleteTree(previous);
            boolean hadCurrent = currentDir().exists();
            if (hadCurrent && !currentDir().renameTo(previous)) {
                deleteTree(staging);
                return 0;
            }
            if (!staging.renameTo(currentDir())) {
                if (hadCurrent) previous.renameTo(currentDir()); // roll back
                deleteTree(staging);
                return 0;
            }
            deleteTree(previous);
            return version;
        } catch (Exception e) {
            return 0; // offline or bad manifest: bundled/stored copy keeps working
        }
    }

    static boolean isSafePath(String path) {
        return path != null && !path.isEmpty()
                && !path.contains("..") && !path.startsWith("/")
                && SAFE_PATH.matcher(path).matches();
    }

    private static byte[] fetch(String url, long maxBytes) throws IOException {
        URLConnection conn = new URL(url).openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(60000);
        conn.setRequestProperty("User-Agent", "YemenTourismApp-OTA");
        conn.setUseCaches(false);
        try {
            if (conn instanceof HttpURLConnection
                    && ((HttpURLConnection) conn).getResponseCode() != 200) {
                throw new IOException(
                        "HTTP " + ((HttpURLConnection) conn).getResponseCode());
            }
            try (InputStream in = conn.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > maxBytes) throw new IOException("too large");
                }
                return out.toByteArray();
            }
        } finally {
            if (conn instanceof HttpURLConnection) {
                ((HttpURLConnection) conn).disconnect();
            }
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        try (InputStream input = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = input.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    static String sha256Hex(byte[] data) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(data);
        StringBuilder sb = new StringBuilder();
        for (byte b : digest) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] children = f.listFiles();
        if (children != null) {
            for (File child : children) deleteTree(child);
        }
        f.delete();
    }
}
