package online.dashtaxi.admin;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

// ადმინ პანელი (საიტის /admin) აპში; ფონურ შეტყობინებებს AlertService აკეთებს.
public class MainActivity extends Activity {
    private static final String HOST = "dashtaxi.online";
    static final String BASE = "https://" + HOST;
    private static final String HOME = BASE + "/admin";
    private static final String OFFLINE = "<meta name=viewport content='width=device-width'><body style='font-family:sans-serif;text-align:center;padding:40px'>"
            + "<h2>კავშირი ვერ დამყარდა</h2><p>შეამოწმე ინტერნეტი.</p><p><a href='" + HOME + "'>თავიდან ცდა</a></p>";
    private static final int PERMISSION = 1, SAVE = 2;

    private WebView web;
    private Boolean alerts; // null = გვერდს ჯერ არაფერი უთქვამს
    private boolean visible, asking, warned;
    private String csv; // შესანახი ფაილი, სანამ ადგილს ირჩევენ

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
        settings.setAllowFileAccess(false);
        settings.setUserAgentString(settings.getUserAgentString() + " DashAdmin/1");
        web.addJavascriptInterface(new Bridge(), "DashAdmin");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new WebChromeClient()); // გვერდის confirm / prompt ფანჯრები
        web.loadUrl(HOME);

        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            asking = true;
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, PERMISSION);
        }
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        asking = false;
        apply();
    }

    @Override protected void onStart() {
        super.onStart();
        visible = true;
        apply(); // სისტემამ სერვისი თუ გათიშა, თავიდან ირთვება
    }

    @Override protected void onStop() {
        visible = false;
        CookieManager.getInstance().flush();
        super.onStop();
    }

    @Override protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    private void apply() {
        if (alerts == null) return;
        Intent service = new Intent(this, AlertService.class);
        if (!alerts) {
            stopService(service);
            return;
        }
        if (visible) startForegroundService(service);
        if (warned || asking) return;
        if (!getSystemService(NotificationManager.class).areNotificationsEnabled()) {
            warned = true;
            tip("შეტყობინებები გამორთულია", "ჩართე, თორემ ახალ შეკვეთას ვერ გაიგებ.",
                    new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
            return;
        }
        // ზოგი ტელეფონი ფონურ აპს თიშავს; ერთხელ ვეუბნებით, სად მოხსნას შეზღუდვა.
        SharedPreferences saved = getPreferences(MODE_PRIVATE);
        if (saved.getBoolean("battery", false) || getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())) return;
        saved.edit().putBoolean("battery", true).apply();
        tip("აპი ფონში არ უნდა გაითიშოს", "გახსენი „ბატარეა“ და აირჩიე შეზღუდვის გარეშე, რომ შეტყობინებები არ დაგაგვიანდეს.",
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
    }

    private void tip(String title, String text, Intent settings) {
        new AlertDialog.Builder(this).setTitle(title).setMessage(text)
                .setPositiveButton("პარამეტრები", (dialog, which) -> open(settings))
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

    // საიტიდან გამოსაძახებელი. WebView სხვა საიტს არ ტვირთავს, ამიტომ მხოლოდ ჩვენი გვერდი ხედავს.
    private final class Bridge {
        @JavascriptInterface public void setAlerts(boolean value) {
            runOnUiThread(() -> {
                alerts = value;
                apply();
            });
        }

        // CSV ანგარიშის შენახვა: ადგილს ადმინი ირჩევს.
        @JavascriptInterface public void save(String name, String content) {
            runOnUiThread(() -> {
                csv = content;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("text/csv").putExtra(Intent.EXTRA_TITLE, name), SAVE);
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "ფაილის შენახვა ვერ მოხერხდა", Toast.LENGTH_LONG).show();
                }
            });
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SAVE || result != RESULT_OK || data == null || data.getData() == null || csv == null) return;
        try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
            out.write(csv.getBytes(StandardCharsets.UTF_8));
            Toast.makeText(this, "შენახულია", Toast.LENGTH_SHORT).show();
        } catch (IOException e) {
            Toast.makeText(this, "ფაილის შენახვა ვერ მოხერხდა", Toast.LENGTH_LONG).show();
        }
        csv = null;
    }

    private static boolean ours(Uri url) {
        return "https".equals(url.getScheme()) && (HOST.equals(url.getHost()) || ("www." + HOST).equals(url.getHost()));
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
}
