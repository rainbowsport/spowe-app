import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// App-Version für die Fusszeile: Commit aus GitHub Actions (GITHUB_SHA), lokal «lokal»
const commit = (process.env.GITHUB_SHA ?? "").slice(0, 7) || "lokal";
const gebaut = new Date().toISOString();

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(commit),
    __APP_GEBAUT__: JSON.stringify(gebaut),
  },
  build: { target: "es2020", sourcemap: false },
});
