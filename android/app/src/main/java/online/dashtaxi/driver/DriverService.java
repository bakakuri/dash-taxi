package online.dashtaxi.driver;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.Locale;

// ხაზზე ყოფნისას ფონში: აგზავნის მდებარეობას და რეკავს ახალ შეკვეთაზე, აპი დაკეცილიც რომ იყოს.
public class DriverService extends Service implements LocationListener {
    static volatile boolean tracking, ringing; // ringing: შეთავაზების ზარი ჯერ არ გაჩერებულა

    static final int ONGOING = 1, OFFER = 2, NEWS = 3;
    private static final long SEND_EVERY = 5000, BEAT = 30000, CHECK = 4000;

    // ყველა გამოძახება ერთ ნაკადზეა, ამიტომ სინქრონიზაცია არ სჭირდება.
    private HandlerThread thread;
    private Handler handler;
    private PowerManager.WakeLock lock;
    private Location last, previous;
    private long sentAt, gpsAt;
    private final Watch watch = new Watch();

    @Override public void onCreate() {
        super.onCreate();
        channels();
        thread = new HandlerThread("driver");
        thread.start();
        handler = new Handler(thread.getLooper());
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ONGOING, ongoing(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(ONGOING, ongoing());
            if (!tracking) begin();
        } catch (SecurityException | IllegalStateException e) {
            // სისტემის მიერ გათიშვის შემდეგ Android ფონიდან ხელახლა გაშვებას არ უშვებს.
            news("აპი გაითიშა", "გახსენი, რომ შეკვეთები მიიღო");
            stopSelf();
        }
        return START_STICKY;
    }

    private void begin() {
        LocationManager locations = getSystemService(LocationManager.class);
        int listening = 0;
        for (String provider : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            try {
                if (!locations.getAllProviders().contains(provider)) continue;
                locations.requestLocationUpdates(provider, 3000, 0, this, thread.getLooper());
                listening++;
            } catch (SecurityException ignored) {
                // მხოლოდ მიახლოებითი მდებარეობა დართო.
            }
        }
        if (listening == 0) throw new SecurityException("no location");
        lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dashtaxi:online");
        lock.setReferenceCounted(false);
        lock.acquire(BEAT * 4);
        tracking = true;
        manager().cancel(NEWS); // ძველი „ხაზიდან გამოხვედი“ აღარ არის აქტუალური
        handler.postDelayed(check, CHECK);
        handler.postDelayed(beat, BEAT);
    }

    @Override public void onDestroy() {
        tracking = false;
        ringing = false;
        getSystemService(LocationManager.class).removeUpdates(this);
        if (lock != null && lock.isHeld()) lock.release();
        manager().cancel(OFFER);
        thread.quitSafely();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) {
        return null;
    }

    @Override public void onLocationChanged(Location location) {
        long now = SystemClock.elapsedRealtime();
        if (LocationManager.GPS_PROVIDER.equals(location.getProvider())) gpsAt = now;
        else if (gpsAt != 0 && now - gpsAt < 15000) return; // GPS უფრო ზუსტია
        previous = last;
        last = location;
        if (now - sentAt >= SEND_EVERY) send();
    }

    // Android 10-სა და უფრო ძველზე ეს სამი აუცილებელია.
    @Override public void onStatusChanged(String provider, int status, Bundle extras) { }
    @Override public void onProviderEnabled(String provider) { }
    @Override public void onProviderDisabled(String provider) { }

    // გაჩერებული მანქანაც უნდა ჩანდეს ხაზზე.
    private final Runnable beat = new Runnable() {
        @Override public void run() {
            if (!tracking) return;
            lock.acquire(BEAT * 4);
            send();
            handler.postDelayed(this, BEAT);
        }
    };

    private void send() {
        if (last == null || !tracking) return;
        sentAt = SystemClock.elapsedRealtime();
        try {
            JSONObject body = new JSONObject().put("lat", last.getLatitude()).put("lon", last.getLongitude())
                    .put("speed", last.hasSpeed() ? last.getSpeed() * 3.6 : 0);
            // მიმართულება საცობების დასათვლელად.
            if (last.hasBearing()) body.put("heading", last.getBearing());
            else if (previous != null && previous.distanceTo(last) > 5) body.put("heading", (previous.bearingTo(last) + 360) % 360);
            Api.post("/api/driver/location", body);
        } catch (Api.Denied e) {
            signedOut();
        } catch (Exception ignored) {
            // კავშირი წყდება: შემდეგ ჯერზე გაიგზავნება.
        }
    }

    private final Runnable check = new Runnable() {
        @Override public void run() {
            if (!tracking) return;
            // ზარი ჩაკეტილ ეკრანზე გახსნილ აპთანაც გრძელდება, სანამ მძღოლი არ შეეხება.
            if (MainActivity.visible && !ringing) {
                watch.pause();
            } else {
                try {
                    handle(Api.get("/api/driver/state"));
                } catch (Api.Denied e) {
                    signedOut();
                } catch (Exception ignored) {
                    // კავშირი წყდება.
                }
            }
            if (tracking) handler.postDelayed(this, CHECK);
        }
    };

    private void handle(JSONObject state) throws Exception {
        JSONObject me = state.getJSONObject("me");
        if (!me.optBoolean("online")) {
            news("ხაზიდან გამოხვედი", me.optInt("paused") > 0
                    ? "შეთავაზებები უპასუხოდ დარჩა. გახსენი და ჩაირთე." : "გახსენი აპი, რომ ისევ ჩაირთო.");
            finish();
            return;
        }
        JSONArray available = state.optJSONArray("available");
        JSONObject offer = available != null && available.length() > 0 ? available.getJSONObject(0) : null;
        JSONObject order = state.optJSONObject("order");
        watch.next(offer == null ? 0 : offer.getInt("id"), order == null ? 0 : order.getInt("id"),
                order == null ? 0 : order.optInt("messages"));
        if (watch.ring) ring(offer);
        if (watch.silence) {
            ringing = false;
            manager().cancel(OFFER);
        }
        if (watch.assigned) news("შეკვეთა მოგენიჭა", order.optString("from_label"));
        if (watch.removed) news("შეკვეთა მოიხსნა", "მგზავრმა ან ადმინმა გააუქმა");
        if (watch.message) news("შეტყობინება მგზავრისგან", "გახსენი ჩატი");
    }

    private void ring(JSONObject offer) {
        int seconds = Math.max(5, offer.optInt("seconds_left", 20));
        Notification n = new Notification.Builder(this, "offer")
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(String.format(Locale.US, "ახალი შეკვეთა · %.2f ₾", offer.optInt("price") / 100.0))
                .setContentText(offer.optString("from_label"))
                .setCategory(Notification.CATEGORY_CALL)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setFullScreenIntent(open(true), true)
                .setContentIntent(open(true))
                .setAutoCancel(true)
                .setTimeoutAfter(seconds * 1000L)
                .build();
        n.flags |= Notification.FLAG_INSISTENT; // რეკავს, სანამ არ გაიხსნება ან ვადა არ გაუვა
        ringing = true;
        manager().notify(OFFER, n);
    }

    private void signedOut() {
        news("შედი თავიდან", "სესიას ვადა გაუვიდა ან ანგარიში შეიზღუდა");
        finish();
    }

    private void finish() {
        tracking = false;
        stopSelf();
    }

    private void news(String title, String text) {
        manager().notify(NEWS, new Notification.Builder(this, "news")
                .setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text)
                .setContentIntent(open(false)).setAutoCancel(true).build());
    }

    private Notification ongoing() {
        return new Notification.Builder(this, "online")
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("ხაზზე ხარ")
                .setContentText("ახალ შეკვეთაზე დარეკავს")
                .setContentIntent(open(false))
                .setOngoing(true)
                .build();
    }

    private PendingIntent open(boolean ring) {
        Intent intent = new Intent(this, MainActivity.class).putExtra("ring", ring).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(this, ring ? 1 : 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private NotificationManager manager() {
        return getSystemService(NotificationManager.class);
    }

    private void channels() {
        NotificationChannel online = new NotificationChannel("online", "ხაზზე ყოფნა", NotificationManager.IMPORTANCE_LOW);
        NotificationChannel offer = new NotificationChannel("offer", "ახალი შეკვეთა", NotificationManager.IMPORTANCE_HIGH);
        offer.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        offer.enableVibration(true);
        offer.setVibrationPattern(new long[]{0, 500, 300, 500});
        NotificationChannel news = new NotificationChannel("news", "შეტყობინებები", NotificationManager.IMPORTANCE_HIGH);
        manager().createNotificationChannels(Arrays.asList(online, offer, news));
    }
}
