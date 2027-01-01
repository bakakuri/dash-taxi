package online.dashtaxi.client;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

// წინასწარი შეკვეთა და ღია საჩივარი: მუდმივი სერვისის გარეშე, დაახლოებით 15 წუთში ერთხელ.
public class LaterJob extends JobService {
    private static final int ID = 1;

    static void schedule(Context context) {
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        if (jobs.getPendingJob(ID) != null) return;
        jobs.schedule(new JobInfo.Builder(ID, new ComponentName(context, LaterJob.class))
                .setPeriodic(15 * 60_000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .build());
    }

    @Override public boolean onStartJob(JobParameters params) {
        Trips.channels(this);
        Trips.io.execute(() -> {
            Trips.State state = Trips.check(this);
            if (state.live) {
                try {
                    startForegroundService(new Intent(this, TripService.class));
                } catch (IllegalStateException | SecurityException e) {
                    // ფონიდან გაშვება აკრძალულია: აპის გახსნისას ჩაირთვება.
                }
            }
            jobFinished(params, false);
            if (!state.any) getSystemService(JobScheduler.class).cancel(ID);
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        return true;
    }
}
