# FriendsPay Developer Guide

## Stack and structure

- **Web app:** Next.js App Router in `app/`, with the existing client interface and behavior in `index.html`, `app.js`, and `style.css`.
- **API and storage:** Node.js HTTP API in `server.js`; `api-server.js` starts it on port `3001`. SQLite data is stored in `friends_money.db`.
- **Web proxy:** `next.config.mjs` forwards API and legacy static asset requests to the API server.
- **Android client:** Flutter source is in `mobile_flutter/`. It calls the same API so web and mobile share accounts and transactions.

## Requirements

- Node.js and npm
- Flutter SDK for Android work
- Android Studio and Android SDK for emulator/device builds

## Start for development

From the repository root:

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. Next.js serves the web app; the API is on port `3001`. Leave the terminal process running while using the app.

## Flutter development

Fetch packages:

```powershell
cd mobile_flutter
flutter pub get
```

Start an Android emulator in Android Studio Device Manager, then run from `mobile_flutter`:

```powershell
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3001
```

For a USB-connected phone, enable USB debugging, approve the computer, and forward the API port:

```powershell
adb reverse tcp:3001 tcp:3001
flutter run --dart-define=API_BASE_URL=http://127.0.0.1:3001
```

For a phone on Wi-Fi, use the PC's reachable Wi-Fi IP address instead of `127.0.0.1`, for example:

```powershell
flutter run --dart-define=API_BASE_URL=http://192.168.8.113:3001
```

The example address can change; check the PC's active Wi-Fi address before building. The phone and PC must share a network, and the firewall must allow local inbound TCP on port `3001`.

Build an Android debug APK:

```powershell
flutter build apk --debug --dart-define=API_BASE_URL=http://10.0.2.2:3001
```

The APK is written to `build/app/outputs/flutter-apk/app-debug.apk`. A distributable release build should use a deployed HTTPS API and an Android release signing key.

## API and data notes

- Keep API requests authenticated through the existing session/token behavior in `mobile_flutter/lib/friends_pay_api.dart`.
- Account and transaction rules are enforced in the server routes in `server.js`; client visibility alone is not authorization.
- Money assignment, acceptance/rejection, and settlement decisions are persisted by the server. An unaccepted pending item must not be counted as a final balance change.
- Back up `friends_money.db` before manual database work. Do not delete or replace it to troubleshoot UI or API issues.

## Common fixes

| Symptom | Check |
| --- | --- |
| `localhost:3000` refuses connection | Start `npm run dev` and wait for Next.js to report Ready. |
| Flutter reports no device | Start the emulator or approve the USB debugging prompt; check with `flutter devices`. |
| `INSTALL_FAILED_USER_RESTRICTED` | Unlock the phone, approve its installer prompt, or enable the vendor's USB install setting. |
| Phone app shows offline | Verify API port `3001`, use the PC LAN IP in `API_BASE_URL`, and allow the local network in Windows Firewall. |
| Emulator app shows offline | Use `10.0.2.2:3001` to reach the host PC from the Android emulator. |
| User must sign in after API restart | The development API keeps authentication sessions in memory; sign in again. |
