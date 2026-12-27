# Study Space — Android app

Offline Android wrapper around [`../index.html`](../index.html) (Capacitor 9 + native Android WebView).
Works on phones and tablets (portrait + landscape, sidebar layout on wide screens, top nav on phones).

- **App name:** Study Space
- **Package:** `com.studyspace.app`
- **Version:** 1.0.0 (versionCode 1)
- **Requires:** Android 8.0+ (API 26)
- **Network:** none — the APK has no `INTERNET` permission; fonts, photos and scripts are bundled.

## Install on your phone

1. Copy `../StudySpace-1.0.0-release.apk` (same file as `dist/StudySpace-1.0.0-release.apk`) to the phone
   (USB cable, Google Drive, WhatsApp to yourself, …).
2. Tap it in the Files app. If asked, allow **Install unknown apps** for the file manager.
3. Open **Study Space**.

With USB debugging enabled you can also install from this PC:
`%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe install -r dist\StudySpace-1.0.0-release.apk`

> Uninstalling the app deletes its saved notes/sessions/settings (everything is stored locally in the WebView's `localStorage`, origin `https://localhost`, key `study-space-v1`).

## What the native shell adds

| Feature | Where |
| --- | --- |
| Keep screen on while the stopwatch or Pomodoro is running | `StudySystemPlugin.java` + `assets/native.js` |
| Local notification at the exact end of a Pomodoro / break (works with the app in the background or the screen locked) | `@capacitor/local-notifications`, scheduled in `assets/native.js`; channel "Study timers", icon `res/drawable/ic_stat_study.xml` |
| Notification permission is requested the first time a timer starts | `assets/native.js` (`ensureNotificationPermission`) |
| Hardware back button: any screen → Home, Home → exit | `assets/native.js` (`App.addListener('backButton')`) |
| Status/navigation bar icons follow the in-app light/dark theme; content draws edge-to-edge with safe-area padding for notches and gesture bars | Core `SystemBars` plugin (`capacitor.config.json`) + safe-area CSS in `index.html` |
| Timer alerts are cleared from the tray when you come back to the app | `assets/native.js` (`appStateChange`) |
| App icon, splash screen (light/dark), Android 13+ themed icon | `resources/` → generated into `android/app/src/main/res` |

Timer hook points are tiny guarded calls in `../index.html` (`nativeSync(...)`, `window.StudyNative`); they do nothing in a normal browser.

## Project layout

```
StudySpaceApp/
  ../index.html            source web app (also works standalone in a browser)
  scripts/
    fetch:assets           re-download Google Fonts + Pexels photos -> assets/{fonts,img} (already vendored)
    build-web.mjs          ../index.html -> www/index.html (strips builder SDK, local fonts/images, injects native bridge)
    build-apk.mjs          runs Gradle and copies the APK to dist/ and the parent folder
    build-ipa.mjs          macOS-only: Xcode build -> dist/*.ipa (unsigned by default, `signed` with TEAM_ID)
    make-icons.mjs         renders resources/icon-*.png + splash*.png from SVG
    fix-adaptive-icons.mjs removes the 16.7% inset from generated adaptive-icon XML, adds monochrome layer
    smoke-web.mjs          headless-Edge test: offline, fonts, hooks, phone + tablet screenshots
  assets/                  source fonts/images + native.js (bridge)
  www/                     generated offline web bundle (input to Capacitor)
  resources/               icon/splash sources for @capacitor/assets
  android/                 native Android project (Gradle)
  ios/                     native iOS project (Xcode/SPM, built on macOS only - see "iOS (.ipa)" below)
  keystore/                release signing keystore + keystore.properties  ← keep private, back it up!
  dist/                    built APKs + screenshots
```

## Rebuilding after editing `../index.html`

```powershell
cd C:\Users\zyann\OneDrive\Desktop\Theme\StudySpaceApp
npm run build:apk          # build:web + cap sync + Gradle assembleRelease -> dist/StudySpace-1.0.0-release.apk
npm run build:apk:debug    # debug variant: dist/StudySpace-1.0.0-debug.apk
node scripts/smoke-web.mjs # optional browser checks + screenshots in dist/screens/
```

- Bump `versionCode` / `versionName` in `android/app/build.gradle` (and `version` in `package.json` for the file name) for each new release.
- `npm run icons` regenerates all launcher/splash densities from `resources/` (runs `fix-adaptive-icons.mjs` afterwards).
- `npm run fetch:assets` is only needed if the font or photo URLs in `index.html` change.

### Toolchain on this PC (portable, no admin install)

| Tool | Location |
| --- | --- |
| JDK 21 (Temurin) | `%LOCALAPPDATA%\Android\jdk\jdk-21.0.13.1+2` (`JAVA_HOME` set at user level) |
| Android SDK (cmdline-tools 24, platform-tools 37.0.3, platforms;android-37.0, build-tools;37.0.0) | `%LOCALAPPDATA%\Android\Sdk` (`ANDROID_HOME` set at user level; also in `android/local.properties`) |
| Gradle 9.8.2 + Android Gradle Plugin 9.4.1 | downloaded by `gradlew` / Capacitor template |

`scripts/build-apk.mjs` finds the JDK/SDK automatically (env vars or the default `%LOCALAPPDATA%\Android` paths).

## Signing

- Release builds are signed with `keystore/studyspace-release.jks` (alias `studyspace`, PKCS12) using the credentials in `keystore/keystore.properties`.
- **Back up `keystore/` and keep it private.** Android only accepts updates to the installed app if they are signed with the same key. If the keystore or password is lost you'd have to uninstall the app (losing its data) before installing a new build.
- `android/app/build.gradle` reads `keystore/keystore.properties` automatically; if the file is missing it produces an unsigned release APK.
- For Google Play later: `cd android; .\gradlew.bat bundleRelease` → `android/app/build/outputs/bundle/release/app-release.aab`.

## iOS (.ipa)

The same Capacitor project has an `ios/` app (**Study Space**, bundle ID `com.studyspace.app`, iOS 16+, version 1.1.0 build 2). The web bundle, icons (`capacitor-assets generate --ios`), `@capacitor/app` and `@capacitor/local-notifications` are shared with Android.

**An `.ipa` can only be compiled on macOS with Xcode** — Apple does not allow iOS builds on Windows, so `scripts/build-ipa.mjs` stops with an explanation there. Use one of:

1. **A Mac:** install Xcode, then in this folder: `npm install && npm run build:ipa` (unsigned) — or open `ios/App/App.xcodeproj` in Xcode and press Run/Archive.
2. **No Mac:** push this repo (`Theme/`, not just `StudySpaceApp/`, so `../index.html` is included) to GitHub and run the same Xcode command on a free macOS GitHub Actions runner; download the `.ipa` artifact.

| Command (on macOS) | Output |
| --- | --- |
| `npm run build:ipa` | `dist/StudySpace-1.1.0-unsigned.ipa` — no Apple account needed to build; install with AltStore / SideStore / Sideloadly, which re-signs it with your free Apple ID on the phone (free installs expire after 7 days and must be refreshed) |
| `TEAM_ID=XXXXXXXXXX npm run build:ipa:signed` | `dist/StudySpace-1.1.0-signed.ipa` — signed with your Apple Developer team (paid program recommended for TestFlight/App Store; free Personal Team in Xcode Signing & Capabilities works for your own devices) |

First run on the Mac also needs `npx cap sync ios` once (it creates the SPM symlinks under `ios/App/CapApp-SPM/symlinks` that Windows cannot create — that step is harmless on Windows and is regenerated automatically by `build-ipa.mjs`).

iOS differences vs Android: timer-end local notifications work (permission asked on first timer); keep-screen-on and the hardware back button are Android-only (`StudySystem` plugin / `backButton` listener in `assets/native.js` degrade to no-ops on iOS, the guarded calls already handle this); there is no `SystemBars` plugin on iOS, so bar styling is a no-op. Bump `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` in `ios/App/App.xcodeproj/project.pbxproj` alongside the Android version for each release.

## Notes & limits

- Study data is device-local only (no accounts, no sync, no cloud backup beyond Android's own app backup if enabled on the phone).
- A timer that is running when the app is force-closed (swiped from Recents) still fires its scheduled notification, but that session is not logged in the app; sessions are recorded when the timer completes with the app alive or when you return to it.
- Notifications need the system permission (Android 13+) and, for exact timing, "Alarms & reminders" — granted automatically through `USE_EXACT_ALARM`; if the user revokes it the app falls back to a slightly less precise alarm.
- No `INTERNET` permission is declared on purpose. All URLs in `www/index.html` are local (the build fails otherwise).
