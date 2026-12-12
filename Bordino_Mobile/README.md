# Bordino Android app (Capacitor)

The app is a thin native shell around the live PWA: it opens `https://lottery.bordino.co/pwa`
(`capacitor.config.json` → `server.url`). Every change deployed to the website shows up in the
app on its next launch — **no app update is needed for website changes.**

Rebuild the APK only when something in this folder changes: name, icon, splash, start URL,
offline page (`www/offline.html`), or a native plugin. Bump `versionCode`/`versionName` in
`android/app/build.gradle` each time, or phones will refuse to install it over the old one.

## Build

```bash
./build-apk.sh        # signed release APK → android/app/build/outputs/apk/release/app-release.apk
cp android/app/build/outputs/apk/release/app-release.apk \
   ../Bordino_Frontend-develop/Bordino_Frontend-develop/public/download/bordino.apk
```

Then rebuild/deploy the frontend; the landing page links to `/download/bordino.apk`.

### Cafe Bazaar copy

```bash
STORE=bazaar ./build-apk.sh   # the same app; its user agent ends «Bazaar» → the site's update links open Bazaar
```

Upload that APK to Bazaar (same signing key, so it updates any copy installed from the site). Its listing
texts are in `store/bazaar/store-listing.txt`; the whole kit (APK, icon, screenshots, texts) is served at
`/download/bordino-bazaar-kit.zip`. Each Bazaar upload needs a higher `versionCode`.

Coins in the Bazaar copy are paid through Bazaar's in-app payment (its rule for digital items), from
app 1.7: `BazaarBillingPlugin` (Kotlin, Poolakey 2.2.0 from JitPack) pays the products `coins_<n>`;
the server (`apps/coins` `bazaar_confirm`) checks Bazaar's signature with the app's RSA public key
(also in `/opt/projects/bordino-lottery-dev/android-keystore/bazaar-iab-rsa-public.txt`) and credits
once; then the purchase is consumed. Unfinished purchases are settled when the coin shop opens.
Needs Docker only (JDK 21 + Android SDK run in containers; SDK lives in the `lottery-android-sdk` volume).

## Signing key — back it up

`/opt/projects/bordino-lottery-dev/android-keystore/` (`bordino-release.jks` + `keystore.properties`)
is **not** in git. Every future update must be signed with this same key; if it is lost, users have
to uninstall the app before they can install a new version. Keep a copy somewhere safe off this server.

## Notes

- The app adds `BordinoApp/<version>` (1.4 on, `BordinoApp/1` before) to the browser user-agent; the landing page uses it to hide the
  «بردینو روی گوشی» install section inside the app.
- Full screen (app 1.8): the status bar is hidden on Android 11+ (swipe down shows it for a moment); older
  Android keeps it, because hiding it there stops the page resizing for the keyboard. Android 15+ opts out of
  forced edge-to-edge (`res/values-v35/styles.xml`), so a camera cutout gets a black strip, never page content.
- Microphone (app 1.9): `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS`, asked only when a page records (the
  «کارت پستال» voice note). Capacitor's WebChromeClient asks Android for both and denies the page without them,
  so apps before 1.9 can only pick an audio file; the site tells them to update.
- Offline: the app shows `www/offline.html` and reloads by itself when the connection is back.
- iPhone: there is no iOS build (needs a Mac + Apple developer account); the landing page shows
  «Add to Home Screen» steps instead, which installs the PWA.
