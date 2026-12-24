# Build NearTalk • Master prompt for Codex

Act as the lead mobile engineer, designer and tester. Build a working, open-source, offline messenger for nearby Android and iPhone users. NearTalk is a replaceable working name. I am a student with a zero-dollar budget. My priorities, in order, are easy installation, reliable communication without internet or cell service, a simple interface, and fast responses on ordinary phones. Take inspiration from the idea behind BitChat. Create an original design and implementation.

Work directly in the project folder containing this file. If I pasted this into a general projects directory, create a new NearTalk folder first. Inspect the existing files, instructions and available tools. Preserve my work and leave unrelated projects alone. Write a short plan, then implement it immediately. Continue through the milestones without waiting for routine decisions. A design, a demo with fake contacts, or a scaffold alone is insufficient. Make reasonable assumptions, document them, and keep building. Do not spend money, publish externally, register accounts, or expose signing secrets.

## The experience to build

Two classmates have installed the app before leaving coverage. There is no SIM, router, cellular data or internet. With both native apps open and Bluetooth enabled, they should be able to find one another, confirm who they are connecting to, and exchange text. For photos, voice notes and live voice calls, help them make a direct local Wi-Fi connection or join a phone-created hotspot without internet. If one person only has the web app, guide both people to this local Wi-Fi mode immediately. They should never need to know a network address or configure a server.

Keep version one to private one-to-one text, voice notes, photos and live audio calls. No phone numbers, accounts, contacts upload, cloud database, internet signaling, push dependency, ads, analytics, subscriptions, groups, feeds, video calls, or multi-hop forwarding. Make first launch work offline in the native apps. A connection needs a nearby peer and a working radio path. Never promise unlimited range, guaranteed background delivery or emergency reliability.

## Prove the hardest parts first

Build two compatible paths into one product. Keep the screens, message format and conversation history consistent across them.

1. **Free web app for both phones.** Deliver an installable HTTPS progressive web app (PWA). Cache all essential assets locally, including fonts, icons, QR tools, codecs and worker files. Provide a clear offline readiness check inside the installed app. Test a cold launch with the network disconnected. Handle missing or evicted caches honestly. This path needs a shared local Wi-Fi network or a compatible hotspot that allows devices to talk to each other. Do not assume Safari can discover nearby Bluetooth peers.
2. **Native Android and iPhone apps.** Bundle the interface and assets for offline use. Implement real Bluetooth Low Energy (BLE) discovery and two-way text without a router or hotspot. Prefer Android BLE APIs and iOS Core Bluetooth with one interoperable GATT protocol. Implement central and peripheral roles where supported, choose roles deterministically, handle simultaneous connections, respect negotiated packet sizes, and support fragmentation, flow control and reconnection. Show the Wi-Fi option when hardware or OS restrictions prevent BLE. Keep discovery foreground-only for the first release. Avoid broadcasting permanent identifiers or full names.
3. **A shared fast local path.** Use WebRTC data channels for text and media transfers and WebRTC audio for calls when a local IP path exists. Use local candidates only with iceServers set to an empty list. No external STUN, TURN, signaling, DNS or cloud service should be required for a conversation. On supported Android devices, add a user-initiated local-only hotspot with a temporary Wi-Fi join QR and a Stop button. Support an existing shared Wi-Fi network with no internet. Never assume every phone can create a hotspot without a data plan.
4. **Offline pairing.** On the shared network, one person taps Show code and the other taps Scan. Exchange the complete offer and answer locally, including gathered ICE candidates. Use a return scan when necessary. Handle QR size limits with bounded compression and sequenced frames, and offer a local copy/paste fallback. Never put session data in public URLs. For already authenticated native peers, exchange signaling over the protected BLE channel so upgrading does not require another scan. Test both directions between a native app and Safari's installed web app. Handle local network permission, browser candidate restrictions, client isolation, and failed negotiation with a timeout and a useful next step.
5. **Early proof.** Before polishing the UI, prove the smallest real message exchange over each path. Start with two independent browser sessions using the actual offline pairing protocol and two native clients using BLE where hardware is available. Check the Android hotspot host can itself talk to a joined client. Record exact combinations tested. If a platform blocks a design, isolate the issue, implement the best working fallback and keep the limitation visible.

Prefer a small shared TypeScript UI and protocol core with Capacitor, native Kotlin and Swift plugins, and local persistence. Verify camera, audio, WebRTC, local networking and secure-context support in the target WebViews early. Use a native adapter where required. Choose another stack if the proof shows a concrete benefit. Prefer maintained open-source dependencies with compatible licenses. Avoid requiring Google Play Services, proprietary networking SDKs, hosted APIs or paid build services. Check current platform documentation before making compatibility claims.

## Simple interface

- On first open, suggest an editable nickname and one primary action, “Find someone”. No sign-up or tutorial carousel.
- Home shows recent chats and a clear way to connect. Show nearby people only when discovery is active. Make “Show code” and “Scan code” easy to find. On the web app, start with “Join the same Wi-Fi or hotspot” and pairing. Never display a fake scanning animation.
- A conversation has the person's name, a plain-language status, one call button, readable bubbles and a composer with photo, text, microphone and send controls. Use “Bluetooth · Text only”, “Wi-Fi · Ready” or “Disconnected”. If someone taps Call while on Bluetooth, offer “Connect over Wi-Fi” and guide them through it. Keep the chat intact.
- Use generous spacing, a single accent color, system fonts, light and dark modes, large touch targets, screen-reader labels, text scaling, safe areas and keyboard-aware layouts. Make it work on a small phone. Avoid technical terms in user-facing copy.
- Ask for the minimum OS permissions at the moment of use. Explain each in one sentence. Use system photo pickers. Request microphone access for recording or calling, and camera access for scanning only. Handle denials, disabled radios and revoked access without blocking unrelated features. Do not ask for blanket storage or contact access.

## Make it fast and dependable

The backend runs on each phone. Separate connection management, authenticated sessions, a durable outbox, local storage and media processing from the UI. Use SQLite on native devices and IndexedDB on the web, or equivalent local stores. Keep work off the UI thread. Never check for internet access to decide whether messaging is possible.

- **Text** appears immediately. Support emoji and multilingual text. Use versioned messages with unique IDs, acknowledgments after durable receipt, duplicate suppression, ordering, bounded retries and backoff. Distinguish queued, sent, delivered and failed. Queue while disconnected. Resume only for the same verified peer. Switching transports must never duplicate or misdirect a message.
- **Photos** use a preview, reasonable compression, orientation correction, metadata removal, thumbnails, chunked transfer, integrity checks, progress, cancellation and retry. Limit size and memory use. Prioritize chat and call traffic over file transfer.
- **Voice notes** support record, cancel, preview, send, playback, duration and seeking. Start with a 60-second limit. Negotiate a format both devices can actually decode. Test recordings in both directions between Android and iPhone.
- **Calls** support ring, accept, decline, mute, hang up, timeout, interruption and clean audio release. Offer speaker switching where supported. Use WebRTC echo cancellation and adaptive audio. Never activate the recipient's microphone before acceptance. Prepare the audio transceiver at initial pairing or use the existing data channel for renegotiation so a call does not need another QR scan. Explain foreground limitations. Do not stream live audio over BLE GATT.
- Start with performance goals of under 100 ms to show an outgoing bubble, under 1 second for 95% of short texts to be acknowledged on a healthy connected link, and under 5 seconds from accepting a call to two-way audio over an established Wi-Fi session. Measure by transport, report device models, sample sizes and actual results. Treat these as targets until measured. Stop idle scans and release radios and audio resources promptly.

## Privacy and safety

Use standard authenticated encryption through maintained libraries. Use WebRTC's encrypted transports with peer fingerprints authenticated through the in-person exchange. For BLE, use a vetted secure session implementation with mutual confirmation such as an established Noise implementation with an appropriate pairing pattern. Never invent cryptography or silently fall back to plaintext. Verify the same peer when changing transports, show a short comparison code from the authenticated handshake where appropriate, warn on identity changes and require explicit acceptance before exchanging private data. Keep keys in platform-protected storage where supported. Document browser storage limitations. Avoid sensitive logs, validate untrusted frames, bound reassembly and reject unexpected files. Allow disconnecting, forgetting a peer and deleting local history and attachments. Explain what remains on the other person's device. Make no claims of independent security review.

## Make installation easy and free

Create a small, mobile-first static install page, ready for free HTTPS hosting such as GitHub Pages. Include a configurable stable URL and a script generating printable SVG and PNG install QR codes locally. Show a short URL under the code. Distinguish the public **Install app** QR from private **Connect phones** codes and temporary **Join Wi-Fi** codes. Do not publish broken links or pretend a placeholder is live.

- **Android** — provide a direct signed APK download from a versioned GitHub Release when available, a checksum and signing certificate fingerprint, plain installation and update steps, plus an immediate web app option. Explain source-specific installation approval and current regional developer verification rules. Document the free limited distribution route and any invitation limits separately from public download. Never ask people to disable device protections. Include an offline APK sharing guide using the phone's existing file-sharing tools where supported.
- **iPhone** — offer “Open in Safari” and illustrate Share → Add to Home Screen → Open as Web App. Ask users to open the installed app once while online to finish caching. Explain the Wi-Fi requirement before installation. Provide a separate native Xcode project and guide for personal testing on a Mac, including free signing expiration. Document the optional school developer fee waiver. Do not advertise a universal free native iPhone download.
- A public download QR requires access to its destination. Recommend installing before going offline. Do not rely on a plain HTTP hotspot page for service workers, camera or microphone access. Never use the install site as a messaging backend.

## Delivery and verification

Implement in runnable milestones. First prove offline text and pairing, then durable chats and recovery, photos and voice notes, audio calls, and finally installation and release packaging. Keep a concise STATUS.md with completed work, commands, test results, blockers and the next task. Continue after each milestone. If signing, devices, or tools are missing, complete all independent work and give exact remaining steps.

Ship source code, an MIT license for original code, third-party notices, README, CONTRIBUTING.md, SECURITY.md, protocol notes, build scripts, dependency lockfiles, automated tests and CI. Include a local Android test APK if buildable, a release signing workflow using owner-supplied secrets, a buildable iOS project, and the static install site and PWA. Never commit private keys. Keep publication manual.

Run builds, lint, type checks, unit and integration tests. Test malformed and duplicate messages, reconnection, cache readiness, interrupted media, permission refusal, key changes, app restart and switching transports. Run two independent clients without internet and check that messaging and calls have no cloud dependency. Include a short physical test checklist for classmates.

| Pair | No router, only Bluetooth | Shared Wi-Fi or compatible offline hotspot |
| --- | --- | --- |
| Native Android ↔ native Android | Text | All four features |
| Native Android ↔ native iPhone | Text | All four features |
| Native iPhone ↔ native iPhone | Text | All four features |
| Android native ↔ iPhone Home Screen app | Unavailable | All four features |
| Home Screen web apps on Android and iPhone | Unavailable | All four features |

This table is a test plan. Replace each target in the results with passed, failed, blocked or untested, based on evidence. On real phones disable cellular data, remove internet access and re-enable only the radios under test. Verify both directions, send 100 short texts, transfer a photo and a voice note, make a two-minute call, disconnect and reconnect. Verify cold launch offline after installation. Browser tests and simulators cannot establish real radio compatibility.

Finish with a short report for a student. Show exactly what works today, where the builds are, how to install on two phones, how to try the first offline chat, how to generate the public QR when hosting is configured, measured performance and any remaining limits. Start building now.

## Platform references to recheck before release

- [Android APK distribution](https://developer.android.com/distribute/marketing-tools/alternative-distribution) and [developer verification](https://developer.android.com/developer-verification/guides), including [free limited distribution](https://developer.android.com/developer-verification/guides/limited-distribution)
- [Android local-only hotspots](https://developer.android.com/develop/connectivity/wifi/localonlyhotspot)
- [Apple personal device testing](https://developer.apple.com/help/account/basics/about-your-developer-account/) and [educational institution enrollment](https://developer.apple.com/help/account/membership/program-enrollment/)
- [iPhone Home Screen web apps](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26) and [Web Bluetooth browser support](https://caniuse.com/web-bluetooth)
- [WebRTC local connection configuration](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/RTCPeerConnection) and [data channels](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels)
