# Android app versions

The backend offers the newest file in this folder to phones that have an older version (ADR-0010). To publish one:

1. In [`android/app/build.gradle.kts`](../../android/app/build.gradle.kts) raise `versionCode` by 1 and set `versionName`.
2. Build it: in the `android` folder run `.\gradlew.bat :app:assembleTrial`.
3. Copy `android/app/build/outputs/apk/trial/app-trial.apk` here and name it `gfs-app-<versionCode>-<versionName>.apk`,
   for example `gfs-app-7-0.4.0.apk`.
4. Optional: say what is new in a text file with the same name, `gfs-app-7-0.4.0.txt`.

The backend does not need a restart. Delete a file here to stop offering it.

Always sign with the same key. Android refuses an update that was signed with another one, and each computer has its own
debug key. APK files are not committed.
