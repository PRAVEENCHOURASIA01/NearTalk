import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: { target: "es2022" },
  resolve: {
    alias: {
      "sodium-universal": new URL("./src/sodium.ts", import.meta.url).pathname,
    },
  },
});
