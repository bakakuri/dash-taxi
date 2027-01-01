package online.dashtaxi.admin;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;

// ფონში ამოწმებს, რას სჭირდება ადმინის ყურადღება, და აცნობებს. Google-ის სერვისები არ სჭირდება.
public class AlertService extends Service {
    private static final String STOP = "stop";
    private static final int ONGOING = 1;
    private static final long EVERY = 20000;

    private HandlerThread thread;
    private Handler handler;
    private PowerManager.WakeLock lock;
    private volatile boolean running;
    private final Feed feed = new Feed(); // მხოლოდ handler-ის ნაკადი იყენებს

    @Override public void onCreate() {
        super.onCreate();
        channels();
        thread = new HandlerThread("alerts");
        thread.start();
        handler = new Handler(thread.getLooper());
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(ONGOING, ongoing(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(ONGOING, ongoing());
        } catch (SecurityException | IllegalStateException e) {
            // სისტემის მიერ გათიშვის შემდეგ Android ფონიდან ხელახლა გაშვებას არ უშვებს.
            news("აპი გაითიშა", "გახსენი, რომ შეტყობინებები მოვიდეს");
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!running) {
            running = true;
            lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dashtaxi:alerts");
            lock.setReferenceCounted(false);
            manager().cancel("news", 0);
            handler.post(check);
        }
        return START_STICKY;
    }

    @Override public void onDestroy() {
        running = false;
        if (lock != null && lock.isHeld()) lock.release();
        thread.quitSafely();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) {
        return null;
    }

    private final Runnable check = new Runnable() {
        @Override public void run() {
            if (!running) return;
            lock.acquire(EVERY * 6);
            try {
                fetch();
            } catch (Exception ignored) {
                // კავშირი წყდება: შემდეგ ჯერზე.
            }
            if (running) handler.postDelayed(this, EVERY);
        }
    };

    private void fetch() throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(MainActivity.BASE + "/api/admin/alerts").openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(8000);
        c.setInstanceFollowRedirects(false);
        String cookie = CookieManager.getInstance().getCookie(MainActivity.BASE);
        if (cookie != null) c.setRequestProperty("Cookie", cookie);
        int status = c.getResponseCode();
        if (status == 401) {
            news("შედი თავიდან", "ადმინის სესიას ვადა გაუვიდა");
            running = false;
            stopSelf();
            return;
        }
        if (status != 200) return;
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n; (n = in.read(buffer)) > 0; ) bytes.write(buffer, 0, n);
            show(new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8)).getJSONArray("items"));
        }
    }

    private void show(JSONArray list) throws Exception {
        Map<String, JSONObject> items = new LinkedHashMap<>();
        for (int i = 0; i < list.length(); i++) {
            JSONObject item = list.getJSONObject(i);
            items.put(item.getString("key"), item);
        }
        feed.next(items.keySet());
        for (String key : feed.removed) manager().cancel(key, 0);
        for (String key : feed.added) {
            JSONObject item = items.get(key);
            String type = item.optString("type");
            if (manager().getNotificationChannel(type) == null) type = "news";
            manager().notify(key, 0, note(type, item.optString("title"), item.optString("text")));
        }
    }

    private void news(String title, String text) {
        manager().notify("news", 0, note("news", title, text));
    }

    private Notification note(String channel, String title, String text) {
        return new Notification.Builder(this, channel)
                .setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(open()).setAutoCancel(true).build();
    }

    private Notification ongoing() {
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, AlertService.class).setAction(STOP),
                PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, "watch")
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("შეტყობინებები ჩართულია")
                .setContentIntent(open())
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(null, "გამორთვა", stop).build())
                .build();
    }

    private PendingIntent open() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE);
    }

    private NotificationManager manager() {
        return getSystemService(NotificationManager.class);
    }

    // თითო ტიპი ცალკე არხია, ტელეფონის პარამეტრებში ცალ-ცალკე რომ გაითიშოს.
    private void channels() {
        int high = NotificationManager.IMPORTANCE_HIGH;
        manager().createNotificationChannels(Arrays.asList(
                new NotificationChannel("watch", "ფონური შემოწმება", NotificationManager.IMPORTANCE_LOW),
                new NotificationChannel("order", "ახალი შეკვეთა", high),
                new NotificationChannel("nodriver", "მძღოლი ვერ მოიძებნა", high),
                new NotificationChannel("driver", "ახალი მძღოლი", high),
                new NotificationChannel("report", "საჩივარი", high),
                new NotificationChannel("news", "სხვა", high)));
    }
}
