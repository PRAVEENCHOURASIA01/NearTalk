# Contributing

Read MASTER_PROMPT.md, STATUS.md and docs/PROTOCOL.md. Use Node 24+ and npm ci. Keep the offline bundle self-contained and avoid permission prompts on launch. Never add sample contacts or log message data.

Run npm run lint, npm test, npm run build and npm run e2e. For native edits run npm run android and the Xcode simulator build in .github/workflows/check.yml where available. Update public/NOTICES.txt with node scripts/notices.mjs after dependency changes. Run node scripts/icons.mjs to regenerate icons from public/mark.svg.

Contribute original code under MIT. Include focused tests, note any on-wire compatibility changes and describe the devices, OS versions and transport actually tested. Do not submit secrets, QR payloads or chat exports. See SECURITY.md for private reporting.
