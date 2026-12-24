import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 180000,
  use: {
    baseURL: "http://127.0.0.1:5184",
    viewport: { width: 375, height: 720 },
    launchOptions: { args: ["--use-fake-device-for-media-stream"] },
  },
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 5184 --strictPort",
    url: "http://127.0.0.1:5184",
  },
});
