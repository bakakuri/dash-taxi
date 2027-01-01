package online.dashtaxi.client;

import android.app.Notification;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

// აქტიური შეკვეთის დროს ფონშიც ამოწმებს სტატუსს. შეკვეთა რომ დასრულდება, ითიშება.
public class TripService extends Service {
    private static final int ONGOING = 1;
    private static final long EVERY = 8000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock lock;
    private boolean running;
    private int started;
    private String shown = "";

    @Override public void onCreate() {
        super.onCreate();
        Trips.channels(this);
        lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dashtaxi:trip");
        lock.setReferenceCounted(false);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        started = startId;
        try {
            Notification note = ongoing(shown, null);
            if (Build.VERSION.SDK_INT >= 34) startForeground(ONGOING, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(ONGOING, note);
        } catch (SecurityException | IllegalStateException e) {
            stopSelf(); // სისტემა ფონიდან გაშვებას არ უშვებს: აპის გახსნისას ჩაირთვება
            return START_NOT_STICKY;
        }
        if (!running) {
            running = true;
            check.run();
        }
        return START_STICKY;
    }

    @Override public void onDestroy() {
        running = false;
        main.removeCallbacksAndMessages(null);
        if (lock.isHeld()) lock.release();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) {
        return null;
    }

    private final Runnable check = new Runnable() {
        @Override public void run() {
            if (!running) return;
            lock.acquire(EVERY * 8);
            Trips.io.execute(() -> {
                Trips.State state = Trips.check(TripService.this);
                main.post(() -> next(state));
            });
        }
    };

    private void next(Trips.State state) {
        if (!running) return;
        if (!state.live) {
            if (state.any) LaterJob.schedule(this);
            running = false; // ახალი შეკვეთა თუ ამასობაში გაჩნდა, შემოწმება თავიდან დაიწყება
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf(started);
            return;
        }
        if (!state.line.equals(shown)) {
            shown = state.line;
            Trips.manager(this).notify(ONGOING, ongoing(state.line, state.token));
        }
        main.postDelayed(check, EVERY);
    }

    private Notification ongoing(String line, String token) {
        return new Notification.Builder(this, "watch")
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Dash Taxi")
                .setContentText(line)
                .setContentIntent(Trips.open(this, token))
                .setOnlyAlertOnce(true)
                .setOngoing(true)
                .build();
    }
}
