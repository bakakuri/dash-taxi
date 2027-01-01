# Dash აპები (Android)

- `client/` — **Dash Taxi** (მგზავრი): საიტი, ჩემი მდებარეობა და შეკვეთის შეტყობინებები (`/api/orders/<token>/alerts`).
- `app/` — **Dash მძღოლი**: კაბინეტი `/driver`, ფონური GPS და ახალი შეკვეთის ზარი.
- `admin/` — **Dash ადმინი**: პანელი `/admin` და ფონური შეტყობინებები (`/api/admin/alerts`).

ინტერფეისი საიტიდან მოდის, ამიტომ მისი ცვლილება აპის თავიდან დაყენებას არ ითხოვს.

## აწყობა

საჭიროა Android SDK (platform 35, build-tools) და JDK 17+.

    DASH_KEYSTORE=/path/dashtaxi.keystore DASH_KEYPASS=... gradle assembleRelease
    cp client/build/outputs/apk/release/client-release.apk ../public/dashtaxi.apk
    cp app/build/outputs/apk/release/app-release.apk ../public/dashtaxi-driver.apk
    cp admin/build/outputs/apk/release/admin-release.apk ../public/dashtaxi-admin.apk

ხელმოწერის გასაღები რეპოზიტორიაში არ ინახება. იმავე გასაღების გარეშე ახალი ვერსია
ძველზე არ დაყენდება.
