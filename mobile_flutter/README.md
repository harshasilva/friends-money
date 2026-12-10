# FriendsPay Flutter for Android

This is the native Flutter mobile client. It uses the existing FriendsPay Node.js/SQLite API, so signed-in mobile and web users share the same accounts and transactions. The Next.js website remains separate.

## Local Android phone over USB

1. From the repository root, start the API server:

   ```powershell
   npm run dev
   ```

2. Enable USB debugging on the phone, connect the cable, approve the debugging prompt, and verify that `adb devices` lists the phone.
3. Forward the phone's API port to the computer:

   ```powershell
   adb reverse tcp:3001 tcp:3001
   ```

4. From this directory, run:

   ```powershell
   flutter pub get
   flutter run --dart-define=API_BASE_URL=http://127.0.0.1:3001
   ```

Android emulators can use the default `http://10.0.2.2:3001` API address.

## Build an APK

For an APK that works outside the USB development setup, deploy the API behind HTTPS first, then build with its public URL:

```powershell
flutter build apk --release --dart-define=API_BASE_URL=https://YOUR_API_HOST
```

The APK is written to `build/app/outputs/flutter-apk/app-release.apk`. A local URL such as `127.0.0.1` only works while the development computer and ADB forwarding are active.
