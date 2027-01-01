package online.dashtaxi.client;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

// რომელ შეკვეთებს ვუყურებთ. ყველა კითხვა და ჩაწერა io ნაკადზე ხდება, რომ ერთმანეთს არ გადაეწეროს.
final class Trips {
    static final String HOST = "dashtaxi.online";
    static final String BASE = "https://" + HOST;
    static final ExecutorService io = Executors.newSingleThreadExecutor();
    static volatile boolean visible;

    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{8,80}");

    static final class State {
        boolean live, any; // live: ფონური სერვისი საჭიროა; any: კიდევ არის რამე საყურებელი
        String line = "", token;
    }

    private static SharedPreferences saved(Context context) {
        return context.getSharedPreferences("trips", Context.MODE_PRIVATE);
    }

    static void watch(Context context, String token, String lang) {
        if (token == null || !TOKEN.matcher(token).matches()) return;
        try {
            SharedPreferences prefs = saved(context);
            JSONObject trip = new JSONObject(prefs.getString(token, "{}"));
            trip.put("lang", lang != null && lang.matches("[a-z]{2}") ? lang : "ka");
            if (!trip.has("mode")) trip.put("mode", "live");
            prefs.edit().putString(token, trip.toString()).apply();
        } catch (JSONException ignored) {
            saved(context).edit().remove(token).apply();
        }
    }

    // ბოლოს ნანახი აქტიური შეკვეთა: აპის გახსნისას პირდაპირ მასზე გადავდივართ.
    static String liveToken(Context context) {
        SharedPreferences prefs = saved(context);
        for (String token : prefs.getAll().keySet()) {
            if (prefs.getString(token, "").contains("\"mode\":\"live\"")) return token;
        }
        return null;
    }

    static boolean watching(Context context) {
        return !saved(context).getAll().isEmpty();
    }

    static State check(Context context) {
        SharedPreferences prefs = saved(context);
        State state = new State();
        for (String token : new ArrayList<>(prefs.getAll().keySet())) {
            String mode = "live", line = "";
            try {
                JSONObject trip = new JSONObject(prefs.getString(token, "{}"));
                mode = trip.optString("mode", "live");
                line = trip.optString("line");
                JSONObject data = fetch(token, trip.optString("lang", "ka"));
                if (data == null) { // შეკვეთა აღარ არსებობს
                    prefs.edit().remove(token).apply();
                    continue;
                }
                mode = data.getString("mode");
                line = data.getString("line");
                announce(context, token, trip, data.getJSONArray("items"));
                if ("done".equals(mode)) {
                    prefs.edit().remove(token).apply();
                    continue;
                }
                prefs.edit().putString(token, trip.put("mode", mode).put("line", line).toString()).apply();
            } catch (IOException | JSONException e) {
                // კავშირი წყდება: შემდეგ ჯერზე.
            }
            state.any = true;
            if ("live".equals(mode)) {
                state.live = true;
                state.line = line;
                state.token = token;
            }
        }
        return state;
    }

    // პირველი პასუხი მხოლოდ საწყისი სურათია; შემდეგ ვაცნობებთ მარტო ახალს, და მხოლოდ ჩაკეცილი აპიდან.
    private static void announce(Context context, String token, JSONObject trip, JSONArray items) throws JSONException {
        JSONArray before = trip.optJSONArray("seen");
        Set<String> seen = new HashSet<>();
        if (before != null) for (int i = 0; i < before.length(); i++) seen.add(before.getString(i));
        JSONArray now = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            String key = item.getString("key");
            now.put(key);
            if (before != null && !seen.contains(key) && !visible) {
                notify(context, token, item.optString("type"), item.optString("title"), item.optString("text"));
            }
        }
        trip.put("seen", now);
    }

    private static JSONObject fetch(String token, String lang) throws IOException, JSONException {
        HttpURLConnection c = (HttpURLConnection) new URL(BASE + "/api/orders/" + token + "/alerts?lang=" + lang).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(8000);
        c.setInstanceFollowRedirects(false);
        int status = c.getResponseCode();
        if (status == 404) return null;
        if (status != 200) throw new IOException("HTTP " + status);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n; (n = in.read(buffer)) > 0; ) bytes.write(buffer, 0, n);
            return new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
        }
    }

    static NotificationManager manager(Context context) {
        return context.getSystemService(NotificationManager.class);
    }

    static void channels(Context context) {
        int high = NotificationManager.IMPORTANCE_HIGH;
        manager(context).createNotificationChannels(Arrays.asList(
                new NotificationChannel("watch", "მიმდინარე შეკვეთა", NotificationManager.IMPORTANCE_LOW),
                new NotificationChannel("order", "შეკვეთის სტატუსი", high),
                new NotificationChannel("chat", "მძღოლის შეტყობინება", high),
                new NotificationChannel("support", "დისპეტჩერის პასუხი", high)));
    }

    static PendingIntent open(Context context, String token) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (token != null) intent.putExtra("token", token);
        return PendingIntent.getActivity(context, token == null ? 0 : token.hashCode(), intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // თითო შეკვეთას თითო სახის ერთი შეტყობინება აქვს: ახალი ძველს ცვლის.
    private static void notify(Context context, String token, String type, String title, String text) {
        int id = "chat".equals(type) ? 2 : "support".equals(type) ? 3 : 1;
        String channel = id == 2 ? "chat" : id == 3 ? "support" : "order";
        manager(context).notify(token, id, new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(open(context, token)).setAutoCancel(true).build());
    }
}
