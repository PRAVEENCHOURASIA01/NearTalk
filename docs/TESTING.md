# Verification report · 0.3.0

| Environment | Observations |
| --- | --- |
| Three Android 16 emulators, mobile data and Wi-Fi off | Debug APK. A direct guest enabled Extend range. The third chose the relay number and compared its code with the original host. Three-way group posts and counts passed. The host and relayed guest exchanged private messages which did not appear on the intermediate phone. Screens in the film are from this test. |
| Interruption | Bluetooth toggled off and on at a directly connected guest. A send during the outage was unconfirmed. The same guest number resumed and a subsequent text was acknowledged. A relayed guest lost connection during a separate interruption. Automatic recovery across a relay is unverified on devices. |
| Software stress tests | 17 Node tests passed. Five concurrent texts from each of 15 clients were delivered and acknowledged in the simulated 20-byte radio queues. Repeated with two guests behind the same relay. Simulated dropped-link recovery restored only pending authorized messages. A different host key failed verification. These simulations do not model radio timing or range. |
| Regression | Chromium direct chat, attachments, call and restart. WebKit small-screen offline launch. Android debug, release assembly, lint, TypeScript, ESLint, and signature v2 and v3 verification. The last change adjusted traffic budgets for the two-relay-client simulation after the three-emulator run. |
| Signed upgrade | A separate Android emulator upgraded from the published 0.2.0 APK to the signed 0.3.0 APK offline and retained its nickname. Migration of populated chat history still needs a physical check. |
| Distribution | The local landing page played the 30-second film. Install QR decoded at 320, 390 and 1280 CSS pixels. The web app reopened offline after caching. |

**Physical testing still required.** Repeat host → Android relay → guest with the last participant outside direct range. Test mixed Android and iPhone radios, slow links, battery drain, locked admission, relay departure, abrupt host loss, and 5, 10 and 15 devices. The group limit includes the host. There is no independent security audit.

## Earlier 0.2.0 baseline

24 December 2026. No physical devices were attached. Bluetooth tests used Android 16 API 36 AOSP emulators and debug builds.

| Scenario | Observed |
| --- | --- |
| Three Android emulators, Wi-Fi and mobile data off | Final transport build passed. Two guests selected the same host number and compared separate codes. Each sent a text with both recipients acknowledged. Three simultaneous senders then sent ten numbered texts each. Scrolling and extracting UI labels found all 30 distinct messages on each phone. No latency estimate from this test. |
| Private selection, removal | Both guests confirmed a separate code, exchanged a private text and got a receipt. Removing a guest closed the private composer and left the other two connected. [Room](screens/group.png) · [Members](screens/members.png) · [Private](screens/private.png) |
| Earlier development builds | Two visible direct phones appeared with distinct numbers. Selecting one exchanged a direct text with it. Force-stopping a guest left the room usable. A guest rejoined with a new number and no earlier history. Ending the room disconnected both guests. An early simultaneous response stalled a guest write. Android logs showed a failed GATT server response. Android room commands now avoid that response path. Repeat on hardware. |
| Software simulation | 15 participants including the host over simulated 20-byte frames, duplicate names, capacity, admission, lock, removal, simultaneous private requests, routing, malformed or repeated posts, guest and host loss. Twelve Node tests passed overall. This does not establish Bluetooth device capacity. |
| Regression | TypeScript, ESLint, Android lint, debug and signed release packaging, unit tests, Swift syntax, Chromium and WebKit tests. WebRTC 100-text local run p95 16.6 ms for UI and acknowledgment, synthetic call signal in 998 ms. Browser measurements do not represent Bluetooth. |

**Next physical tests** — Begin with three phones and try each host role. Verify the correct phone among several advertisements, decline a code, send concurrent texts, compare receipt counts and try removal during a private draft. Repeat with duplicate names. Lock the group, switch off a guest radio, walk out and back, end the host and rejoin. Check actual maximum membership at 5, 10 and 15 with Android and iPhone mixes, battery use, range, interference, sustained latency, permission denial and screen locking. Compare the signed APK upgrade over 0.1.0. Do not rely on this preview for safety-critical communication.

## Earlier 0.1.0 baseline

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
