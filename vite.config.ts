import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { apiPlugin } from "./dev/api-plugin.ts";

export default defineConfig({
  plugins: [react(), tailwindcss(), apiPlugin()],
  // Libraries change rarely, so they get their own file and stay cached when the app is updated.
  build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: "vendor", test: /node_modules/ }] } } } },
});
