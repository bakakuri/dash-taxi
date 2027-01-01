package online.dashtaxi.client;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

// მგზავრის საიტი აპში; აქტიური შეკვეთის შეტყობინებებს TripService აკეთებს.
public class MainActivity extends Activity {
    private static final String HOME = Trips.BASE + "/";
    private static final String OFFLINE = "<meta name=viewport content='width=device-width'><body style='font-family:sans-serif;text-align:center;padding:40px'>"
            + "<h2>კავშირი ვერ დამყარდა</h2><p>შეამოწმე ინტერნეტი.</p><p><a href='" + HOME + "'>თავიდან ცდა</a></p>";
    private static final int LOCATION = 1, NOTIFY = 2;

    private WebView web;
    private GeolocationPermissions.Callback geo;
    private String geoOrigin;
    private boolean asked, askedPrecise;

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
        settings.setAllowFileAccess(false);
        settings.setUserAgentString(settings.getUserAgentString() + " DashClient/1");
        web.addJavascriptInterface(new Bridge(), "DashClient");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Browser());

        Trips.channels(this);
        String path = page(getIntent());
        if (path == null) {
            String token = Trips.liveToken(this);
            path = token == null ? HOME : order(token);
        }
        web.loadUrl(path);
    }

    private static String order(String token) {
        return Trips.BASE + "/order/" + Uri.encode(token);
    }

    // შეტყობინებიდან გახსნისას შეკვეთის გვერდზე გადავდივართ.
    private static String page(Intent intent) {
        String token = intent == null ? null : intent.getStringExtra("token");
        return token == null ? null : order(token);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String path = page(intent);
        if (path != null && !path.equals(web.getUrl())) web.loadUrl(path);
    }

    @Override protected void onStart() {
        super.onStart();
        Trips.visible = true;
        Trips.manager(this).cancelAll(); // ნანახი შეტყობინებები აღარ უნდა ეკიდოს
        if (Trips.watching(this)) follow();
    }

    @Override protected void onStop() {
        Trips.visible = false;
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

    // სერვისი მხოლოდ ღია აპიდან ირთვება; თუ საყურებელი აღარაფერია, თვითონ გაითიშება.
    private void follow() {
        if (Trips.visible) startForegroundService(new Intent(this, TripService.class));
    }

    private boolean granted(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasLocation() {
        return granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request == LOCATION && geo != null) {
            geo.invoke(geoOrigin, hasLocation(), false);
            geo = null;
        }
        if (request == NOTIFY && Trips.watching(this)) follow();
    }

    private void open(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            // ტელეფონს ასეთი აპი არ აქვს.
        }
    }

    private static boolean ours(Uri url) {
        return "https".equals(url.getScheme()) && (Trips.HOST.equals(url.getHost()) || ("www." + Trips.HOST).equals(url.getHost()));
    }

    // საიტიდან გამოსაძახებელი. WebView სხვა საიტს არ ტვირთავს, ამიტომ მხოლოდ ჩვენი გვერდი ხედავს.
    private final class Bridge {
        // შეკვეთის გვერდი გვეუბნება, რომელ შეკვეთას ვუყუროთ.
        @JavascriptInterface public void watch(String token, String lang) {
            Trips.io.execute(() -> {
                Trips.watch(MainActivity.this, token, lang);
                runOnUiThread(() -> {
                    if (Build.VERSION.SDK_INT >= 33 && !asked && !granted(Manifest.permission.POST_NOTIFICATIONS)) {
                        asked = true;
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFY);
                    }
                    follow();
                });
            });
        }

        @JavascriptInterface public void share(String url) {
            runOnUiThread(() -> open(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, url), "Dash Taxi")));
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
        // მდებარეობას მაშინ ვითხოვთ, როცა საიტი ითხოვს (მთავარ ეკრანზე „საიდან“ თვითონ ივსება).
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (!ours(Uri.parse(origin))) callback.invoke(origin, false, false);
            // მხოლოდ მიახლოებითი ნებართვისას ერთხელ ვთხოვთ ზუსტს: თორემ „საიდან“ კილომეტრებით ცდება.
            else if (granted(Manifest.permission.ACCESS_FINE_LOCATION) || (askedPrecise && hasLocation())) callback.invoke(origin, true, false);
            else {
                askedPrecise = true;
                geo = callback;
                geoOrigin = origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, LOCATION);
            }
        }
    }
}
