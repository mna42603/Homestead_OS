import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function buildId() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12);
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "development";
  }
}

export default defineConfig(({ mode }) => {
  const isDemo = mode === "demo" || mode === "demo-hosted";
  const isHostedDemo = mode === "demo-hosted";
  return {
    plugins: [
      react(),
      ...(isDemo ? [{
        name: "homestead-demo-csp",
        transformIndexHtml(html: string) {
          const connect = isHostedDemo ? "'self'" : "'none'";
          const csp = `default-src 'self'; connect-src ${connect}; img-src 'self' data: blob:; media-src 'self' data: blob:; object-src 'none'; frame-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; base-uri 'self'; form-action 'self'`;
          return html.replace("<head>", `<head><meta name="robots" content="noindex,nofollow,noarchive"><meta http-equiv="Content-Security-Policy" content="${csp}">`);
        },
      }] : []),
    ],
    define: { __APP_BUILD_ID__: JSON.stringify(buildId()) },
    server: {
      proxy: {
        "/api": "http://127.0.0.1:4173",
      },
    },
  };
});
