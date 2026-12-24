# Verification report · 0.1.0

Test date 24 December 2026. Development host Mac17,4, macOS 27.3, ARM64. All radio measurements below are virtual. No physical phones were attached.

## Observed results

| Environment | Outcome | Evidence and limits |
| --- | --- | --- |
| Two Android 16 AOSP ARM64 emulators, API 36, Pixel 6 profiles, WebView 133.0.6943.137 | Passed | Installed debug APK, cold start with Wi-Fi and data off, GATT discovery, confirmation, bidirectional text, receipts. Initial 100-message burst produced all 100 distinct IDs by visible test label on both clients. Android instrumentation checked bundled assets. |
| Same pair, Bluetooth-only media build | Passed | Checked Wi-Fi disabled and mobile_data=0 on both. Sent a compact photo in one direction while sending a two-second voice note in the other. Text arrived before the voice transfer finished. Both showed the picture, playable note controls and duration after force-stop and Android reboot. An earlier build lost access to a Blob after restart. New records store bytes in strict IndexedDB transactions. |
| Same pair, Wi-Fi upgrade | Passed | On the shared emulator Wi-Fi subnet, exchanged signaling over authenticated BLE without a QR rescan. History and peer were retained. Text, Android picker photo, 11-second and short voice notes, incoming call, accept, mute and hang-up controls exercised. No physical sound check. This virtual network may have upstream access. |
| Android local-only hotspot | Blocked | Host returned a reservation and showed Join Wi-Fi. Second emulator did not see the temporary network. Host-to-client traffic needs a device test. |
| Chromium 161.0.8219.4, two isolated contexts | Passed | Production app, QR payload exchange via paste, confirmation, 100 alternating multilingual texts, JPEG, WAV, decline, accept, mute, hang-up, queued text after restart, reconnect and local deletion. A separate extended run kept both playback clocks moving for two minutes. Synthetic microphones. Browser HTTP requests blocked after load for the chat. |
| Chromium cold start | Passed | New page in offline context, readiness, cache entry removal, missing-file report, camera refusal and online repair. |
| Playwright WebKit, macOS | Passed | Profile restored with browser offline at 320 px in dark mode. Chromium ↔ WebKit proof exchanged encrypted text with each side offering in turn. Browser permissions pre-granted. No iPhone or native WebView claim. |
| iOS simulator build | Passed | Swift parse and plist/project validation passed locally. GitHub Actions compiled the simulator target. Running on real iPhones and personal signing remain untested. |
| Node and Android checks | Passed | Eight Node tests, TypeScript, ESLint, Android debug, unit test, instrumentation build, unsigned release and lint. Android lint reported warnings about resources, API-specific settings and dependency versions, no errors. The Android release was signed locally. APK signature schemes v2 and v3 verified. The public download matched the local file byte for byte. Physical installation remains untested. |

## Timing

- Virtual GATT, two simultaneous senders, 50 outgoing texts each. The app recorded 95th-percentile submit-to-durable-ACK times of **409 ms** from the advertiser and **277 ms** from the central. See [advertiser](screens/speed-host.png) and [central](screens/speed-peer.png). A rolling session-only summary appears in Chat options. It records successful text acknowledgments, never message content.
- Same-machine Chromium local WebRTC, one run of 100 alternating messages. The 95th percentile for the displayed bubble and delivered label was **16 ms** each, sampled on animation frames. Resolution is about one frame. One accepted synthetic call had measurable nonzero audio on both receiving tracks within **833 ms**. These are lab observations, not predictions for real phones.
- An initial Chromium attempt without media permission timed out during ICE checks. Browser tests grant synthetic permissions. The app asks for microphone access only when recording or calling. A fixed wait also occasionally ended a simulated recording before samples arrived. The regression test now waits for the capture clock.
- No measurements for real BLE throughput, range, battery drain, background delivery or physical microphone quality. Device targets remain under 100 ms for a bubble, under one second for 95% of acknowledgments and under five seconds to establish speech.

## Physical device matrix

| Phone pair | Bluetooth only | Shared Wi-Fi | Local hotspot |
| --- | --- | --- | --- |
| Native Android ↔ native Android | Untested | Untested | Untested |
| Native Android ↔ native iPhone | Untested | Untested | Untested |
| Native iPhone ↔ native iPhone | Untested | Untested | Untested |
| Native Android ↔ iPhone Home Screen web app | Blocked by web transport | Untested | Untested |
| Android and iPhone Home Screen web apps | Blocked by web transport | Untested | Untested |

## Two-classmate checklist

1. Record phone models, OS, WebView/browser, app version, permission state and distance. Install first. Launch installed web apps once online and check Ready offline.
2. Disable cellular data and internet access. Force-close and relaunch. With only Bluetooth enabled, pair the native apps. Try rejecting a code, then reconnect. Swap visible/search roles on the next run.
3. Send 50 short texts each with emoji and different languages. Count unique receipts and record the value in Chat options on each phone. Send a photo and short voice note both ways, play and seek. Interrupt a transfer, cancel or retry and check that a quick text still gets through. Reboot and inspect history.
4. Join an isolated Wi-Fi network without internet. Try a local-only Android hotspot separately. Verify the host itself can message its joined client. Stop the hotspot afterward. Confirm an existing Bluetooth peer upgrades without a second identity or duplicate history.
5. For web pairs, use Show code, Scan code and the return scan. Swap directions including native Android ↔ installed Safari. Test camera refusal, microphone refusal, local network denial, screen lock and reconnect. Confirm unrelated features still work.
6. Repeat 100 texts and both media types over Wi-Fi. Check call decline, timeout, mute and a two-minute call. Measure time from acceptance to clear speech both ways. Confirm microphone indicators turn off. Record pass, failure or blocker separately for each mode. Do not save private codes in test reports.
