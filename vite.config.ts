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
  const isDemo = mode === "demo";
  return {
    plugins: [
      react(),
      ...(isDemo ? [{
        name: "homestead-demo-csp",
        transformIndexHtml(html: string) {
          const csp = "default-src 'self'; connect-src 'none'; img-src 'self' data: blob:; media-src 'self' data: blob:; object-src 'none'; frame-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; base-uri 'self'; form-action 'self'";
          return html.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${csp}">`);
        },
      }] : []),
    ],
    define: { __APP_BUILD_ID__: JSON.stringify(buildId()) },
  };
});
