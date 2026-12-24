# NearTalk · 0.2.0 · 24 Dec 2026

The original MASTER_PROMPT.md describes one-to-one v1. The user subsequently requested Bluetooth first, end-to-end encrypted private chats, GitHub distribution, selecting a person among many nearby phones, and offline groups. See README.md for operation and docs/TESTING.md for evidence.

## Completed

- Native Bluetooth discovery uses a fresh public six-digit number and a separate ten-character Noise comparison. All phones need the updated native app for Bluetooth. Direct chats retain the original identity store, history, attachments, outbox, receipts and WebRTC upgrade. The installable web app supports one-to-one local Wi-Fi only.
- Live Bluetooth text rooms use a trusted host and up to 14 guests, limited by the radios. Members can separately verify a private side chat through the host. The host sees group text, membership and routing. Rooms do not persist history or replay missed messages. No mesh, automatic host succession or background delivery. No independent review.
- Android and iOS adapters support multiple guest connections. Android-to-Android group writes now use commands following a GATT response collision during concurrent sends. Receipt counts depend on encrypted application acknowledgments. Changes are in src/room.ts, src/roomView.ts, src/radio.ts, src/connect.ts, src/main.ts and both NearRadio plugins.

## Verified

- npm run lint, npm test (12), npm run build, npm run android, Android release assembly, signature v2/v3 and Swift parse. Chromium and WebKit regression tests passed. GitHub Actions compiled the iOS simulator with the new adapter. No iPhone distribution build.
- Three Android 16 emulators with Wi-Fi and mobile data disabled. Final transport build exchanged group texts, all 30 concurrent messages were visible on each emulator, private side chat worked, and removing a member isolated the disconnected private chat. Earlier builds exercised direct crowd selection, group rejoin, host exit and abrupt guest loss. The 15-member capacity test used software links. No physical devices. All test emulators stopped.
- Local packages in artifacts/ include NearTalk-0.2.0.apk, .sha256, .json, the debug APK and web ZIP. Use source scripts/env.sh for the project-local JDK, SDK and Gradle. Retain and back up the original private signing identity separately. Never use the debug identity for public updates.
- GitHub Releases distributes the signed Android preview. The manual Pages workflow validates the public APK and deploys website/ and the cached web app. Run node website/build.mjs after npm run build. The website QR decoded locally at 320, 390 and 1280 CSS pixels.

## Next

1. Start with three real Android phones, then mixed iPhone pairs via Xcode. Run the physical checklist in docs/TESTING.md. Check concurrent sends and actual connection limits under interference before increasing group size. Measure battery, latency, range, reconnects and background interruptions.
2. Check Android 0.1.0 to 0.2.0 signed upgrades and old history. Check permissions, cameras, audio quality, large histories and storage pressure. The earlier emulator hotspot was invisible to its client. Host-to-client traffic still needs a physical test.
3. Obtain independent review before recommending for sensitive use. Verify eligibility and signing for each distribution channel before any stable release.
