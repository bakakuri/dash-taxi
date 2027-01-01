package online.dashtaxi.driver;

import android.webkit.CookieManager;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

// საიტის API იმავე სესიით, რომლითაც მძღოლი შევიდა (ქუქი WebView-დან).
final class Api {
    static final String HOST = "dashtaxi.online";
    static final String BASE = "https://" + HOST;

    // სესია გაუქმდა ან ანგარიში დაიბლოკა.
    static final class Denied extends IOException {
        Denied() { super("denied"); }
    }

    static JSONObject get(String path) throws IOException, JSONException {
        return call(path, null);
    }

    static void post(String path, JSONObject body) throws IOException, JSONException {
        call(path, body);
    }

    private static JSONObject call(String path, JSONObject body) throws IOException, JSONException {
        HttpURLConnection c = (HttpURLConnection) new URL(BASE + path).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(8000);
        c.setInstanceFollowRedirects(false);
        String cookie = CookieManager.getInstance().getCookie(BASE);
        if (cookie != null) c.setRequestProperty("Cookie", cookie);
        if (body != null) {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = c.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
        }
        int status = c.getResponseCode();
        if (status == 401 || status == 403) throw new Denied();
        if (status != 200) throw new IOException("HTTP " + status);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n; (n = in.read(buffer)) > 0; ) bytes.write(buffer, 0, n);
            return new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
        }
    }
}
