import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  // inlined data: URLs would be blocked by the manifest CSP
  build: { assetsInlineLimit: 0 },
  plugins: [tailwindcss()],
});
