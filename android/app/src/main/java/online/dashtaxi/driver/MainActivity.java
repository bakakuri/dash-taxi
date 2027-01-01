package online.dashtaxi.driver;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

// მძღოლის კაბინეტი (საიტის /driver) აპში; ფონურ საქმეს DriverService აკეთებს.
public class MainActivity extends Activity {
    static volatile boolean visible;

    private static final int PERMISSIONS = 1, PHOTO = 2;
    private static final Locale GEORGIAN = new Locale("ka", "GE");
    private static final String HOME = Api.BASE + "/driver";
    private static final String OFFLINE = "<meta name=viewport content='width=device-width'><body style='font-family:sans-serif;text-align:center;padding:40px'>"
            + "<h2>კავშირი ვერ დამყარდა</h2><p>შეამოწმე ინტერნეტი.</p><p><a href='" + HOME + "'>თავიდან ცდა</a></p>";

    private WebView web;
    private TextToSpeech tts;
    private volatile boolean voice;
    private Boolean online; // null = გვერდს ჯერ არაფერი უთქვამს
    private boolean asking, warned;
    private ValueCallback<Uri[]> files;
    private Uri photo;
    private GeolocationPermissions.Callback geo;
    private String geoOrigin;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        FrameLayout root = new FrameLayout(this);
        root.addView(web);
        // Android 15-ზე შიგთავსი სისტემური ზოლების ქვეშ იხატება, ამიტომ ადგილს თვითონ ვუტოვებთ.
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setUserAgentString(settings.getUserAgentString() + " DashDriver/1");
        web.addJavascriptInterface(new Bridge(), "DashDriver");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Browser());

        tts = new TextToSpeech(this, status -> {
            if (status != TextToSpeech.SUCCESS || tts.isLanguageAvailable(GEORGIAN) < TextToSpeech.LANG_AVAILABLE) return;
            tts.setLanguage(GEORGIAN);
            voice = true;
        });

        wake(getIntent());
        web.loadUrl(HOME);
        askPermissions();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        wake(intent);
    }

    // ზარიდან გახსნილი აპი ჩაკეტილ ეკრანზეც უნდა გამოჩნდეს.
    private void wake(Intent intent) {
        if (Build.VERSION.SDK_INT < 27) return;
        boolean ring = intent != null && intent.getBooleanExtra("ring", false);
        setShowWhenLocked(ring);
        setTurnScreenOn(ring);
    }

    @Override protected void onStart() {
        super.onStart();
        visible = true;
        apply(); // სისტემამ სერვისი თუ გათიშა, თავიდან ირთვება
    }

    // ეკრანს შეეხო: შეთავაზება დაინახა, ზარი ჩერდება.
    @Override public void onUserInteraction() {
        if (!DriverService.ringing) return;
        DriverService.ringing = false;
        getSystemService(NotificationManager.class).cancel(DriverService.OFFER);
    }

    @Override protected void onStop() {
        visible = false;
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(false);
        CookieManager.getInstance().flush();
        super.onStop();
    }

    @Override protected void onDestroy() {
        tts.shutdown();
        web.destroy();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true); // აპი არ იხურება: ხაზზე რჩები
    }

    private boolean granted(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasLocation() {
        return granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private void askPermissions() {
        List<String> need = new ArrayList<>();
        if (!granted(Manifest.permission.ACCESS_FINE_LOCATION)) {
            need.add(Manifest.permission.ACCESS_FINE_LOCATION);
            need.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS)) need.add(Manifest.permission.POST_NOTIFICATIONS);
        if (need.isEmpty() || asking) return;
        asking = true;
        requestPermissions(need.toArray(new String[0]), PERMISSIONS);
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        asking = false;
        if (geo != null) {
            geo.invoke(geoOrigin, hasLocation(), false);
            geo = null;
        }
        apply();
    }

    // ხაზზე ყოფნა: ფონური სერვისი და ჩართული ეკრანი.
    private void apply() {
        Intent service = new Intent(this, DriverService.class);
        if (Boolean.TRUE.equals(online) && hasLocation()) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (visible) startForegroundService(service);
            if (getSystemService(NotificationManager.class).areNotificationsEnabled()) batteryTip();
            else notificationTip();
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (Boolean.FALSE.equals(online)) stopService(service);
        }
    }

    // შეტყობინებების გარეშე ფონში ზარი არ იქნება.
    private void notificationTip() {
        if (warned || asking) return;
        warned = true;
        new AlertDialog.Builder(this)
                .setTitle("შეტყობინებები გამორთულია")
                .setMessage("ჩართე, თორემ დაკეცილი აპი ახალ შეკვეთაზე ვერ დარეკავს.")
                .setPositiveButton("ჩართვა", (dialog, which) -> open(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())))
                .setNegativeButton("მოგვიანებით", null)
                .show();
    }

    // ზოგი ტელეფონი ფონურ აპს თიშავს; ერთხელ ვეუბნებით, სად მოხსნას შეზღუდვა.
    private void batteryTip() {
        SharedPreferences saved = getPreferences(MODE_PRIVATE);
        if (saved.getBoolean("battery", false)) return;
        if (getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())) return;
        saved.edit().putBoolean("battery", true).apply();
        new AlertDialog.Builder(this)
                .setTitle("აპი ფონში არ უნდა გაითიშოს")
                .setMessage("გახსენი „ბატარეა“ და აირჩიე შეზღუდვის გარეშე, რომ ახალი შეკვეთა არ გამოგრჩეს.")
                .setPositiveButton("პარამეტრები", (dialog, which) -> open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null))))
                .setNegativeButton("მოგვიანებით", null)
                .show();
    }

    private void open(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            // ტელეფონს ასეთი აპი არ აქვს.
        }
    }

    private static boolean ours(Uri url) {
        return "https".equals(url.getScheme()) && (Api.HOST.equals(url.getHost()) || ("www." + Api.HOST).equals(url.getHost()));
    }

    // საიტიდან გამოსაძახებელი. WebView სხვა საიტს არ ტვირთავს, ამიტომ მხოლოდ ჩვენი გვერდი ხედავს.
    private final class Bridge {
        @JavascriptInterface public void setOnline(boolean value) {
            runOnUiThread(() -> {
                online = value;
                if (value && !hasLocation()) askPermissions();
                apply();
            });
        }

        // true = მდებარეობას აპი აგზავნის და გვერდმა აღარ უნდა გაგზავნოს.
        @JavascriptInterface public boolean tracking() {
            return DriverService.tracking;
        }

        @JavascriptInterface public boolean hasVoice() {
            return voice;
        }

        @JavascriptInterface public void speak(String text) {
            if (voice) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "nav");
        }

        @JavascriptInterface public void stopSpeaking() {
            if (voice) tts.stop();
        }
    }

    private final class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (ours(request.getUrl())) return false;
            open(new Intent(Intent.ACTION_VIEW, request.getUrl())); // ტელეფონის ნომერი და გარე ბმული
            return true;
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
        }

        @Override public void onPageFinished(WebView view, String url) {
            CookieManager.getInstance().flush();
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            ((ViewGroup) view.getParent()).removeView(view);
            recreate();
            return true;
        }
    }

    private final class Browser extends WebChromeClient {
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (!ours(Uri.parse(origin))) callback.invoke(origin, false, false);
            else if (hasLocation()) callback.invoke(origin, true, false);
            else {
                geo = callback;
                geoOrigin = origin;
                askPermissions();
            }
        }

        // დოკუმენტის ფოტო: კამერა ან გალერეა.
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (files != null) files.onReceiveValue(null);
            files = callback;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
            Intent chooser = Intent.createChooser(pick, "ფოტო");
            photo = null;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, "dashtaxi-" + System.currentTimeMillis() + ".jpg");
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                photo = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (photo != null) {
                    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{camera});
                }
            }
            try {
                startActivityForResult(chooser, PHOTO);
            } catch (ActivityNotFoundException e) {
                files.onReceiveValue(null);
                files = null;
            }
            return true;
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PHOTO || files == null) return;
        Uri chosen = result != RESULT_OK ? null : data != null && data.getData() != null ? data.getData() : photo;
        // კამერისთვის მომზადებული ცარიელი ჩანაწერი, თუ არ გამოვიყენეთ, გალერეაში არ უნდა დარჩეს.
        if (photo != null && !photo.equals(chosen)) getContentResolver().delete(photo, null, null);
        files.onReceiveValue(chosen == null ? null : new Uri[]{chosen});
        files = null;
        photo = null;
    }
}
