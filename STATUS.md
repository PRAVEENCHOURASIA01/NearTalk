# NearTalk · Android preview 0.3.0

The original MASTER_PROMPT.md covers one-to-one v1. The user subsequently requested Bluetooth first, encrypted private messaging, public GitHub distribution, offline groups, improved scale, a UI redesign and a 30-second ad. The release remains experimental until physical testing and independent security review.

## Implemented

- A new inbox, search, onboarding illustration, bottom sheets and color-coded room and private chat views. Native Bluetooth for direct messages, photos, voice notes and live text groups. Wi-Fi WebRTC for one-to-one web use, media and calls. No account or cloud messaging service.
- Optional Android relay for up to two downstream phones per direct guest. Membership still requires host verification. One extra hop, no host replacement. Temporary key-pinned return after group link loss and bounded retry for outstanding deliveries. Private side chats require reverification. See docs/PROTOCOL.md and SECURITY.md.
- Separated aggregate traffic, one-time expected receipts and relay allowances from sender limits after burst failures. Fixed stale partial counts. Per-link queues cap both records and bytes.
- GitHub Pages serves the download site, cached web app under app/ and a captioned 720p film. The 1080p master, signed APK, checksum, certificate metadata and web ZIP are release assets. The animation and music sources are in campaign/. The public QR links to installation only.

## Verification

- npm run lint, npm test (17), npm run build, npm run android, Android release assembly, signature v2/v3 verification, GitHub iOS simulator build, Chromium and WebKit regression tests. No signed iPhone build.
- Three Android 16 emulators with Wi-Fi and data off exchanged group and private texts over a relay. A direct guest returned after a Bluetooth interruption. One attempted send remained unconfirmed. Relay-client recovery after interruption still needs verification. The last adjustment to traffic budgets was tested in software. A separate emulator upgraded the signed 0.2.0 APK to 0.3.0 offline and retained its profile. Emulators are stopped.
- 15 simulated participants, 75 distinct short texts on each, all 14 other clients acknowledged per sender. Passed both with direct connections and with two guests sharing a relay. No range, capacity, throughput or battery inference for physical phones. See docs/TESTING.md.
- The film has 900 frames over 30 seconds and a stereo AAC track. Staged player playback, offline web relaunch and install QR at 320, 390 and 1280 CSS pixels passed.

## Continue here

1. Use the same signed build on three physical Android phones. Check profile and saved conversations after upgrade, then test direct chat and relay with the guest outside host range. Try a slow or departing relay, interrupted writes, lock, removal, repeated joins and screen locking. Measure sustained latency and battery at 5, 10 and 15 devices. Real hardware may support fewer.
2. Test native iPhones via Xcode and mixed radios. Check Android local hotspot traffic, microphones, route changes, browser permissions and storage pressure. The previous emulator hotspot was invisible to its client.
3. Review the protocol and signing process independently before any stable release. Keep the original private signing identity backed up outside Git. The local SDK and JDK are available via source scripts/env.sh. See README.md for manual publishing.
