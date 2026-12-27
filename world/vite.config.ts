import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const portfolioRoot = resolve(__dirname, "..");

function resumePage() {
  return readFileSync(resolve(portfolioRoot, "resume.html"), "utf8")
    .replace('href="css/style.css"', 'href="resume.css"')
    .replace(/href="index\.html"/g, 'href="./"')
    .replace(/href="contact\.html"/g, 'href="mailto:mateteriya@gmail.com"');
}

function resumeCss() {
  return readFileSync(resolve(portfolioRoot, "css/style.css"));
}

function resume(): Plugin {
  return {
    name: "mashter-resume",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        if (url === "/resume.html") {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(resumePage());
        } else if (url === "/resume.css") {
          res.setHeader("Content-Type", "text/css; charset=utf-8");
          res.end(resumeCss());
        } else next();
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "resume.html", source: resumePage() });
      this.emitFile({ type: "asset", fileName: "resume.css", source: resumeCss() });
    },
  };
}

export default defineConfig(({ mode }) => {
  const open = mode === "open";
  return {
    plugins: [react(), open && resume()],
    base: process.env.PAGES_BASE || "./",
    build: {
      outDir: resolve(portfolioRoot, "site", open ? "open" : "studio"),
      emptyOutDir: true,
      chunkSizeWarningLimit: 2000,
    },
  };
});
