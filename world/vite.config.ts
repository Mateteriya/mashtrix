import { readFileSync, writeFileSync } from "node:fs";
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

const LAYOUT_FILE = resolve(__dirname, "src/layout.data.ts");

function numbers(obj: Record<string, unknown>, keys: string[]) {
  return `{ ${keys.map((k) => {
    const v = obj[k];
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`bad ${k}`);
    return `${k}: ${v}`;
  }).join(", ")} }`;
}

function record<T>(obj: Record<string, T>, line: (v: T) => string, pad = "  ") {
  const entries = Object.entries(obj);
  if (!entries.length) return "{}";
  return `{\n${entries.map(([k, v]) => `${pad}${JSON.stringify(k)}: ${line(v)},`).join("\n")}\n${pad.slice(2)}}`;
}

/** Dev-only endpoint behind the «Сохранить в код» button. */
function layoutSaver(): Plugin {
  return {
    name: "mashter-layout-saver",
    apply: "serve",
    handleHotUpdate({ file }) {
      if (resolve(file) === LAYOUT_FILE) return [];
    },
    configureServer(server) {
      server.middlewares.use("/__layout", (req, res) => {
        const origin = req.headers.origin;
        if (req.method !== "POST" || (origin && new URL(origin).host !== req.headers.host)) {
          res.statusCode = 403;
          res.end("forbidden");
          return;
        }
        let body = "";
        req.setEncoding("utf8");
        req.on("data", (chunk) => { body += chunk; });
        req.on("end", () => {
          try {
            const data = JSON.parse(body);
            const layout = record<Record<string, unknown>>(data.layout, (v) => numbers(v, ["x", "y", "z", "scale", "yaw"]));
            const overlays = record<Record<string, unknown>>(data.overlays, (v) => numbers(v, ["x", "y", "scale", "rotate"]));
            const stars = record<Record<string, Record<string, unknown>>>(data.stars, (group) =>
              record(group, (v) => numbers(v, ["x", "y", "scale"]), "    "));
            writeFileSync(LAYOUT_FILE, [
              "// Расстановка острова. Этот файл перезаписывает кнопка «Сохранить в код» в режиме «Расстановка».",
              'import type { LayoutId, OverlayPose, Pose, StarPose } from "./layout";',
              "",
              `export const SAVED_LAYOUT: Record<LayoutId, Pose> = ${layout};`,
              "",
              "/** Сдвиги надписей в долях экрана, масштаб и поворот в градусах. */",
              `export const SAVED_OVERLAYS: Record<string, OverlayPose> = ${overlays};`,
              "",
              "/** Сдвиги звёзд в долях экрана и их масштаб, по хранилищам созвездий. */",
              `export const SAVED_STARS: Record<string, Record<string, StarPose>> = ${stars};`,
              "",
            ].join("\n"));
            res.end("ok");
          } catch (err) {
            res.statusCode = 400;
            res.end(String(err));
          }
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const open = mode === "open";
  return {
    plugins: [react(), open && resume(), !open && layoutSaver()],
    base: process.env.PAGES_BASE || "./",
    build: {
      outDir: resolve(portfolioRoot, "site", open ? "open" : "studio"),
      emptyOutDir: true,
      chunkSizeWarningLimit: 2000,
    },
  };
});
