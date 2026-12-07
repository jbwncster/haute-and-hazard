# Haute & Hazard Android Playtest

Offline Android wrapper for the v7.9 Solo Circuit digital playtest. The app runs entirely on-device and uses the repository's local HTML, CSS, JavaScript, Queen, Stage, Automa, and card data. Runs save in WebView local storage.

## Build

Install Android SDK platform 37 (Android 17 Cinnamon Bun), Android SDK Build Tools 37.0.0, JDK 17, and Gradle 8.13 or use the Gradle wrapper. Then run:

```sh
./gradlew assembleGooglePlayDebug
./gradlew assembleAptoideDebug
./gradlew bundleGooglePlayRelease
```

The Google Play variant uses version code 1; Aptoide uses version code 2 with the same package name and signing configuration. Aptoide requires a signed APK and does not accept AAB files. The release Gradle build reads signing values from a local `signing.properties` file; copy `signing.properties.example` and keep the private key outside version control.

The app compiles and targets API 37 (Android 17 Cinnamon Bun). The `googlePlay` flavor uses version code 1; the `aptoide` flavor uses version code 2 so the alternative-store build can outrank the Play build. Aptoide accepts signed APKs, not AABs. Google Play releases should be uploaded as a signed Android App Bundle (AAB); this project is a playtest build and still needs a public support email, store listing assets, content declarations, and a reviewed final package name before submission.

## Gameplay scope

The Solo Circuit automates the core deck, Look, shopping, Stage, and House Automa loop. Penalty supply contains the v7.9 set of 20 negative cards (5 Wardrobe Malfunction, 10 The Chop, 5 Extermination). Solo battle losses, ties, and winner choices apply the corresponding negative-card bookkeeping and Final Judging subtracts penalty values. Individual card and Queen effects that the browser prototype already labels as not automated remain visible in card text and are not represented as fully implemented.

**Penalty automation scope:** Solo battles award Wardrobe Malfunction and The Chop. The five Extermination cards are tracked in the supply, but this playtest does not automate Extermination awards.
