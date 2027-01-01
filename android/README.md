# Dash მძღოლი (Android)

მძღოლის კაბინეტი `https://dashtaxi.online/driver` აპში, ფონური GPS-ით და ახალი შეკვეთის ზარით.
ინტერფეისი საიტიდან მოდის, ამიტომ მისი ცვლილება აპის თავიდან დაყენებას არ ითხოვს.

## აწყობა

საჭიროა Android SDK (platform 35, build-tools) და JDK 17+.

    DASH_KEYSTORE=/path/dashtaxi.keystore DASH_KEYPASS=... gradle assembleRelease
    cp app/build/outputs/apk/release/app-release.apk ../public/dashtaxi-driver.apk

ხელმოწერის გასაღები რეპოზიტორიაში არ ინახება. იმავე გასაღების გარეშე ახალი ვერსია
ძველზე არ დაყენდება.
