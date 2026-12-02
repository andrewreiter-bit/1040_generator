import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

// `npm run ui:dev` (developers): screens on :5173 with hot reload, API calls passed to the server on :5174.
// `npm run ui:build`: the screens into ui/dist/, which the server serves for `npm run ui`.
export default defineConfig({
  root: __dirname + "web",
  plugins: [react()],
  build: { target: "es2022", chunkSizeWarningLimit: 1500, outDir: __dirname + "dist", emptyOutDir: true },
  server: { host: "127.0.0.1", port: 5173, proxy: { "/api": "http://127.0.0.1:5174" } },
});
