#!/usr/bin/env bash
set -euo pipefail
export JAVA_HOME="$JAVA_HOME_21_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
toolbin="$ANDROID_HOME/cmdline-tools/latest/bin"
if [ ! -x "$toolbin/sdkmanager" ]; then
  sdktool=$(find -L "$ANDROID_HOME/cmdline-tools" -path '*/bin/sdkmanager' -type f 2>/dev/null | sort -V | tail -1 || true)
  if [ -z "$sdktool" ]; then
    zip="$RUNNER_TEMP/android-cli.zip"
    curl -fsSL --retry 3 https://dl.google.com/android/repository/commandlinetools-linux-17093898_latest.zip -o "$zip"
    echo "004febf4fc1c08a429c3a8bb9811ce5b48c69652  $zip" | sha1sum -c
    unzip -q "$zip" -d "$RUNNER_TEMP/hh-sdk-cli"
    sdktool="$RUNNER_TEMP/hh-sdk-cli/cmdline-tools/bin/sdkmanager"
  fi
  toolbin=$(dirname "$sdktool")
fi
export PATH="$toolbin:$PATH"
test -c /dev/kvm
sudo chmod a+rw /dev/kvm
test -r /dev/kvm -a -w /dev/kvm
sdk_list=$(sdkmanager --sdk_root="$ANDROID_HOME" --list)
pick() {
  local a="$1" b="$2"
  if grep -Fq "$a " <<< "$sdk_list"; then echo "$a"; else echo "$b"; fi
}
platform=$(pick "platforms;android-37.0" "platforms;android-37")
if [ "$DEVICE_API" = 37 ]; then
  image=$(pick "system-images;android-37.0;default;x86_64" "system-images;android-37;default;x86_64")
else
  image="system-images;android-34;default;x86_64"
fi
printf 'Platform: %s; emulator image: %s\n' "$platform" "$image"
yes | sdkmanager --sdk_root="$ANDROID_HOME" --licenses >/dev/null || test "${PIPESTATUS[1]}" = 0
sdkmanager --sdk_root="$ANDROID_HOME" --install "$platform" "$image" "emulator" "platform-tools" "build-tools;35.0.0"
emulator -accel-check
node --version
root=$PWD
(cd android-app && ./gradlew --no-daemon --console=plain assembleGooglePlayDebug assembleAptoideDebug)
nodebin=$(find "$AGENT_TOOLSDIRECTORY/node" -path '*/x64/bin/node' -type f | sort -V | tail -1)
test -x "$nodebin"
adb start-server
export ANDROID_AVD_HOME="$RUNNER_TEMP/hh-avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd -n hh-smoke -k "$image" -p "$ANDROID_AVD_HOME/hh-smoke.avd" --force
printf '\nhw.lcd.width=720\nhw.lcd.height=1600\nhw.lcd.density=320\n' >> "$ANDROID_AVD_HOME/hh-smoke.avd/config.ini"
emulator -avd hh-smoke -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -memory 4096 -gpu swiftshader_indirect -accel on > "$RUNNER_TEMP/hh-emu.log" 2>&1 &
pid=$!
cleanup(){
  rc=$?
  if [ "$rc" != 0 ]; then
    tail -75 "$RUNNER_TEMP/hh-emu.log" || true
    timeout 8 adb logcat -d -t 100 AndroidRuntime:E chromium:E '*:S' || true
  fi
  kill "$pid" 2>/dev/null || true
}
trap cleanup EXIT
booted=0
for _ in $(seq 1 80); do
  if [ "$(timeout 5 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" = "1" ] &&
      timeout 6 adb shell cmd package path android | grep -F 'package:'; then booted=1; break; fi
  kill -0 "$pid"
  sleep 3
done
test "$booted" = 1
test "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" = "$DEVICE_API"
adb shell wm dismiss-keyguard
adb shell cmd connectivity airplane-mode enable
test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
adb shell svc wifi disable
adb shell svc data disable
adb shell dumpsys webviewupdate | grep -m1 'Current WebView package' || true
pkg=com.jakeweiner.hauteandhazard
launch(){
  adb shell am start -W -n "$pkg/.MainActivity" | tee "$RUNNER_TEMP/hh-launch.txt"
  grep -F 'Status: ok' "$RUNNER_TEMP/hh-launch.txt"
  for _ in $(seq 1 40); do
    if apppid=$(adb shell pidof "$pkg" | tr -d '\r') && [ -n "$apppid" ]; then
      adb forward tcp:9226 "localabstract:webview_devtools_remote_$apppid" >/dev/null
      if curl --noproxy '*' --max-time 2 -fsS http://127.0.0.1:9226/json 2>/dev/null | grep -F 'android_asset/www/index.html' >/dev/null; then return; fi
    fi
    sleep 2
  done
  echo 'The app did not expose its bundled WebView'; return 1
}
for flavor in googlePlay aptoide; do
  adb uninstall "$pkg" >/dev/null 2>&1 || true
  adb install --no-incremental "$root/android-app/app/build/outputs/apk/$flavor/debug/app-$flavor-debug.apk"
  case "$flavor" in googlePlay) expected=0.2.0-googleplay ;; aptoide) expected=0.2.0-aptoide ;; esac
  adb shell dumpsys package "$pkg" | grep -F "versionName=$expected"
  launch
  "$nodebin" scripts/android-device-smoke-qa.cjs save "$RUNNER_TEMP/$flavor.json"
  adb shell am force-stop "$pkg"
  launch
  "$nodebin" scripts/android-device-smoke-qa.cjs verify "$RUNNER_TEMP/$flavor.json"
  adb shell am force-stop "$pkg"
  launch
  "$nodebin" scripts/android-device-smoke-qa.cjs reset "$RUNNER_TEMP/$flavor.json"
  printf 'PASS Android API %s %s: fresh install, offline launch, save/resume, reset persisted.\n' "$DEVICE_API" "$flavor"
  printf 'PASS Android API %s %s: fresh install, offline launch, save/resume, reset persisted.\n' "$DEVICE_API" "$flavor" >> "$GITHUB_STEP_SUMMARY"
done
