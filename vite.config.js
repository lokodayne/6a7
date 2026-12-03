import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

try {
  const envFile = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envFile) && process.loadEnvFile) process.loadEnvFile(envFile);
} catch {}

const require = createRequire(import.meta.url);
const hubHandler = require("./api/hub.js");
const renderHandler = require("./api/render.js");
const { isSpaPath } = require("./lib/routes.js");

function attachBackendMiddleware(middlewares, publicDir) {
  middlewares.use((req, res, next) => {
    const rawUrl = req.url || "/";
    const parsed = new URL(rawUrl, `http://${req.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(parsed.pathname);

    if (pathname.startsWith("/api/")) {
      hubHandler(req, res);
      return;
    }

    if (pathname !== "/" && isSpaPath(pathname)) {
      req.url = "/";
      next();
      return;
    }

    if (
      pathname !== "/" &&
      !pathname.startsWith("/@") &&
      !pathname.startsWith("/src/") &&
      !pathname.startsWith("/node_modules/") &&
      !pathname.startsWith("/assets/") &&
      /^\/[a-zA-Z0-9_-]+\/?$/.test(pathname)
    ) {
      const clean = pathname.replace(/^\/+|\/+$/g, "");
      const staticDirIndex = path.join(publicDir, clean, "index.html");
      const staticFile = path.join(publicDir, clean);
      if (fs.existsSync(staticDirIndex) || (fs.existsSync(staticFile) && fs.statSync(staticFile).isFile())) {
        next();
        return;
      }
      renderHandler(req, res);
      return;
    }

    next();
  });
}

function class6a7FullstackPlugin() {
  const publicDir = path.resolve(process.cwd(), "public");
  return {
    name: "class6a7-fullstack-backend",
    configureServer(server) {
      attachBackendMiddleware(server.middlewares, publicDir);
    },
    configurePreviewServer(server) {
      attachBackendMiddleware(server.middlewares, publicDir);
    }
  };
}

export default defineConfig({
  plugins: [react(), class6a7FullstackPlugin()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    target: "es2019",
    cssCodeSplit: true,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          react: ["react", "react-dom"]
        }
      }
    }
  }
});
