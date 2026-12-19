import { execFileSync } from "node:child_process";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

function buildId() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12);
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "development";
  }
}

export default defineConfig(({ command, mode }) => {
  const isDemo = mode === "demo" || mode === "demo-hosted";
  const isHostedDemo = mode === "demo-hosted";
  const isDevelopmentServer = command === "serve";
  return {
    plugins: [
      react(),
      ...(isDemo ? [{
        name: "homestead-demo-csp",
        transformIndexHtml(html: string) {
          // Vite injects an inline React-refresh preamble and opens a same-origin
          // WebSocket before application code runs. Permit those development-only
          // transports so a browser-local demo can be exercised over the LAN.
          // Built demo artifacts retain the strict, no-inline/no-network policy.
          const connect = isDevelopmentServer ? "'self' ws: wss:" : isHostedDemo ? "'self'" : "'none'";
          const script = isDevelopmentServer ? "'self' 'unsafe-inline'" : "'self'";
          const csp = `default-src 'self'; connect-src ${connect}; img-src 'self' data: blob:; media-src 'self' data: blob:; object-src 'none'; frame-src 'none'; style-src 'self' 'unsafe-inline'; script-src ${script}; base-uri 'self'; form-action 'self'`;
          return html.replace("<head>", `<head><meta name="robots" content="noindex,nofollow,noarchive"><meta http-equiv="Content-Security-Policy" content="${csp}">`);
        },
      }] : []),
    ],
    build: { manifest: true },
    worker: { format: "es" },
    define: { __APP_BUILD_ID__: JSON.stringify(buildId()) },
    test: { exclude: ["browser-tests/**", "installed-browser/**", "**/node_modules/**", "**/dist/**", "**/dist-demo/**", "**/dist-demo-hosted/**"] },
    server: {
      proxy: {
        "/api": "http://127.0.0.1:4173",
      },
    },
  };
});
