// Builds the whole portfolio from content/: pages, project cases, resume,
// and machine-readable versions (ai.json, llms.txt). Run: node build/build.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { splitFrontmatter, parseBlocks, blockText, inline, esc, pair, labelValue } from "./lib.mjs";
import { loadHistory, saveHistory, trackBlocks } from "./history.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = (...p) => path.join(root, "content", ...p);
const site = JSON.parse(fs.readFileSync(C("site.json"), "utf8"));
const pulse = fs.existsSync(C("pulse.json")) ? JSON.parse(fs.readFileSync(C("pulse.json"), "utf8")) : { projects: {} };
const historyFile = C(".history.json");
const history = loadHistory(historyFile);
const today = new Date().toISOString().slice(0, 10);
const warnings = [];

const readMd = (rel) => ({ rel, ...splitFrontmatter(fs.readFileSync(C(rel), "utf8")) });
const list = (v) => (Array.isArray(v) ? v : v ? String(v).split(",").map((s) => s.trim()).filter(Boolean) : []);

const projects = fs
  .readdirSync(C("projects"))
  .filter((f) => f.endsWith(".md"))
  .map((f) => readMd(`projects/${f}`))
  .sort((a, b) => (a.data.order ?? 99) - (b.data.order ?? 99));
const byId = Object.fromEntries(projects.map((p) => [p.data.id, p]));

// ---------- dates, plurals, pulse ----------

const ruDate = (iso) =>
  iso ? new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)).replace(" г.", "") : "";

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

const rawActivity = (id) => {
  const a = pulse.projects?.[id]?.activity;
  if (!a || a.error) return 0;
  return (a.source === "git" ? a.month * 2 : 0) + (a.filesMonth ?? a.month ?? 0);
};
const maxActivity = Math.max(1, ...projects.map((p) => rawActivity(p.data.id)));

function pulseOf(id) {
  const p = pulse.projects?.[id] ?? {};
  const a = p.activity && !p.activity.error ? p.activity : null;
  const live = p.live ?? null;
  let line = "";
  if (a?.source === "git") line = `${a.month} ${plural(a.month, "коммит", "коммита", "коммитов")} за месяц · последний ${ruDate(a.last)}`;
  else if (a) line = `последняя правка ${ruDate(a.last)}`;
  return {
    line,
    weeks: a ? (a.source === "git" ? a.weeks : a.weeks) : null,
    live: live?.ok ?? null,
    activity: rawActivity(id) / maxActivity,
  };
}

function sparkline(weeks) {
  if (!weeks) return "";
  const max = Math.max(1, ...weeks);
  const bars = weeks
    .map((v, i) => {
      const h = Math.max(1.5, (v / max) * 18);
      return `<rect x="${i * 7}" y="${20 - h}" width="5" height="${h}" rx="1.5"${v ? "" : ' class="idle"'}/>`;
    })
    .join("");
  return `<svg class="spark" viewBox="0 0 ${weeks.length * 7} 20" aria-hidden="true">${bars}</svg>`;
}

// ---------- markdown rendering with line history ----------

const LEAF = new Set(["p", "h", "list", "note", "secret", "facts", "cards"]);

function leaves(blocks, acc = []) {
  for (const b of blocks) {
    if (b.type === "cols") b.cols.forEach((c) => leaves(c, acc));
    else if (LEAF.has(b.type)) acc.push(b);
  }
  return acc;
}

function attachHistory(key, blocks) {
  const ls = leaves(blocks);
  const metas = trackBlocks(history, key, ls.map(blockText), today);
  ls.forEach((b, i) => (b.meta = metas[i]));
}

const metaAttr = (m) => (m ? ` data-born="${m.born}" data-edited="${m.edited}" data-edits="${m.edits}"` : "");

function render(blocks) {
  return blocks.map(renderBlock).join("\n");
}

function renderBlock(b) {
  const a = metaAttr(b.meta);
  switch (b.type) {
    case "h":
      return `<h${b.level}${a}>${inline(b.text)}</h${b.level}>`;
    case "p":
      return `<p${a}>${inline(b.text)}</p>`;
    case "list":
      return `<ul${a}>${b.items.map((i) => `<li>${inline(i)}</li>`).join("")}</ul>`;
    case "note":
      return `<div class="note"${a}>${render(b.children)}</div>`;
    case "secret":
      return `<details class="secret"${a}><summary>${inline(b.arg)}</summary>${render(b.children)}</details>`;
    case "facts":
      return factsHtml(b.children.flatMap((c) => c.items ?? []), a);
    case "cards":
      return `<div class="skills"${a}>${(b.children.flatMap((c) => c.items ?? []))
        .map((i) => {
          const m = i.match(/^\*\*(.+?)\*\*\s*(.*)$/);
          return m ? `<div class="skill"><strong>${inline(m[1])}</strong>${inline(m[2])}</div>` : `<div class="skill">${inline(i)}</div>`;
        })
        .join("")}</div>`;
    case "cols":
      return `<div class="grid-2 cols">${b.cols.map((c) => `<div>${render(c)}</div>`).join("")}</div>`;
    default:
      warnings.push(`unknown block :::${b.type}`);
      return render(b.children ?? []);
  }
}

function factsHtml(items, attr = "") {
  return `<div class="facts"${attr}>${items
    .map((i) => {
      const [label, value] = labelValue(i);
      return `<div class="fact"><span>${esc(label)}</span>${inline(value)}</div>`;
    })
    .join("")}</div>`;
}

// ---------- layout ----------

function actionsHtml(items, P) {
  if (!items?.length) return "";
  return `<div class="actions">${items
    .map((s, i) => {
      const [label, href] = pair(s);
      const url = /^(https?:|mailto:)/.test(href) ? href : P + href;
      const ext = /^https?:/.test(href) ? ' target="_blank" rel="noreferrer"' : "";
      return `<a class="btn ${i ? "btn-ghost" : "btn-primary"}" href="${url}"${ext}>${esc(label)}</a>`;
    })
    .join("\n")}</div>`;
}

function layout({ title, description, depth = 0, current, main, footerLabel, footerLink, scripts = [], data }) {
  const P = depth ? "../" : "";
  const nav = site.nav
    .map((n) => `<a href="${P}${n.href}"${n.href === current ? ' aria-current="page"' : ""}>${esc(n.label)}</a>`)
    .join("\n          ");
  const fl = footerLink ?? { href: `mailto:${site.email}`, label: site.email };
  return `<!doctype html>
<html lang="${site.lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="icon" href="${P}img/mt-saturn-gold.png" />
    <link rel="alternate" type="application/json" href="${P}ai.json" title="Портфолио для ИИ-ассистентов" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,650&family=Manrope:wght@400;600;700&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="${P}css/style.css" />
  </head>
  <body data-base="${P}">
    <header class="site-header">
      <div class="wrap nav">
        <a class="brand" href="${P}index.html"><img src="${P}img/mt-saturn-gold.png" alt="" />${esc(site.brand)}</a>
        <button class="nav-toggle" type="button" data-nav-toggle aria-expanded="false">Меню</button>
        <nav class="nav-links" data-nav-links>
          ${nav}
          <span class="tools">
            <button class="tool" type="button" data-layer-toggle aria-pressed="false" title="Кто что делал в каждом проекте и история каждого абзаца">Авторство</button>
            <button class="tool" type="button" data-sound-toggle aria-pressed="false" title="Звуки из студии Up&amp;Down">Звук</button>
          </span>
        </nav>
      </div>
    </header>
${main}
    <footer class="site-footer">
      <div class="wrap footer-row">
        <span class="footer-brand"><img class="footer-saturn" data-secret src="${P}img/mt-saturn-gold.png" alt="" />${esc(site.brand)} · ${esc(footerLabel)}</span>
        <span class="footer-links">
          <a href="${fl.href.startsWith("mailto:") || fl.href.startsWith("http") ? fl.href : P + fl.href}">${esc(fl.label)}</a>
          <a href="${P}resume.html">Резюме</a>
          <a href="${P}llms.txt" title="Текстовая версия для ИИ-ассистентов">Для ИИ</a>
        </span>
      </div>
    </footer>
    ${data ? `<script>window.__PF = ${JSON.stringify(data).replace(/</g, "\\u003c")};</script>` : ""}
    <script src="${P}js/sound.js"></script>
    <script src="${P}js/main.js"></script>
    ${scripts.map((s) => `<script src="${P}js/${s}"></script>`).join("\n    ")}
  </body>
</html>
`;
}

function pageHero(d, P, extra = "") {
  return `      <section class="page-hero">
        <p class="kicker">${esc(d.kicker)}</p>
        <h1>${esc(d.heading ?? d.title)}</h1>
        ${extra}
        ${d.lead ? `<p class="lead">${inline(d.lead)}</p>` : ""}
        ${actionsHtml(list(d.actions).length ? d.actions : [], P)}
      </section>`;
}

// ---------- project pieces ----------

function whoClass(v) {
  const s = String(v).toLowerCase();
  if (s === "я") return "me";
  if (s.includes("+")) return "mix";
  return "ai";
}

function authorshipHtml(d) {
  const a = d.authorship;
  if (!a || typeof a !== "object") return "";
  return `<div class="authorship" data-layer-only>
            <span class="authorship-title">Кто что делал</span>
            <ul>${Object.entries(a)
              .map(([k, v]) => `<li class="who who--${whoClass(v)}"><b>${esc(k)}</b>${esc(v)}</li>`)
              .join("")}</ul>
          </div>`;
}

function projectCard(p, P, heading = "h3") {
  const d = p.data;
  const [img, alt] = pair(d.cover);
  const pl = pulseOf(d.id);
  const chips = list(d.chips).map((c) => `<span class="chip">${esc(c)}</span>`).join("");
  const live = pl.live === true ? '<span class="live-dot" title="Сайт сейчас открывается"></span>' : "";
  return `<article class="card" data-project="${d.id}" data-tags="${esc(list(d.tags).join(","))}" data-order="${d.order}">
            <img src="${P}img/${img}" alt="${esc(alt)}" loading="lazy" />
            <div class="card-body">
              <div class="meta">${chips}</div>
              <${heading}>${live}${esc(d.title)}</${heading}>
              <p class="muted">${inline(d.summary)}</p>
              ${pl.line ? `<p class="pulse-line">${sparkline(pl.weeks)}<span>${esc(pl.line)}</span></p>` : ""}
              ${authorshipHtml(d)}
              <a class="more" href="${P}projects/${d.id}.html">Разбор проекта</a>
            </div>
          </article>`;
}

function observatoryData(P) {
  return projects.map((p) => {
    const pl = pulseOf(p.data.id);
    return {
      id: p.data.id,
      title: p.data.title,
      href: `${P}projects/${p.data.id}.html`,
      planet: p.data.planet ?? "gold",
      mass: p.data.mass ?? 0.8,
      activity: pl.activity,
      live: pl.live,
      line: pl.line,
    };
  });
}

// ---------- pages ----------

const outputs = {};
const write = (rel, html) => (outputs[rel] = html);

function buildHome() {
  const page = readMd("pages/home.md");
  const d = page.data;
  const blocks = parseBlocks(page.body);
  attachHistory(page.rel, blocks);
  const dl = site.dilemmas;
  const dilemmas = dl
    ? `      <section class="wrap section dilemmas" data-dilemmas>
        <div class="section-head">
          <div>
            <p class="kicker">Мечтастер</p>
            <h2>${esc(dl.title)}</h2>
            <p class="muted">${esc(dl.lead)}</p>
          </div>
          <button class="tool tool--light" type="button" data-dilemma-reset hidden>Сбросить</button>
        </div>
        <div class="dilemma-row">
          ${dl.questions
            .map(
              (q) => `<fieldset class="dilemma" data-question="${q.id}">
            <legend>${esc(q.text)}</legend>
            ${q.options.map((o) => `<button type="button" class="dilemma-option" data-tags='${esc(JSON.stringify(o.tags))}'>${esc(o.label)}</button>`).join("\n            ")}
          </fieldset>`
            )
            .join("\n          ")}
        </div>
        <p class="note dilemma-advice" data-advice hidden></p>
        <div class="grid-3 project-grid" data-project-grid>
          ${projects.map((p) => projectCard(p, "")).join("\n          ")}
        </div>
      </section>`
    : "";
  const main = `    <main>
      <section class="wrap hero">
        <div>
          <p class="kicker">${esc(d.kicker)}</p>
          <h1>${esc(d.heading)}</h1>
          <p class="lead">${inline(d.lead)}</p>
          ${actionsHtml(d.actions, "")}
        </div>
        <figure class="observatory">
          <div class="lens">
            <canvas data-observatory role="img" aria-label="Обсерватория: проекты в виде планет на орбитах"></canvas>
          </div>
          <figcaption>Каждая планета — проект. Чем больше работы за последний месяц, тем быстрее орбита. Наведите, чтобы узнать, нажмите, чтобы открыть.</figcaption>
          <ul class="sr-only">${projects.map((p) => `<li><a href="projects/${p.data.id}.html">${esc(p.data.title)}</a></li>`).join("")}</ul>
        </figure>
      </section>
${dilemmas}
      <section class="wrap section">
        ${render(blocks)}
      </section>
    </main>`;
  write(
    "index.html",
    layout({
      title: d.title,
      description: d.description,
      current: "index.html",
      main,
      footerLabel: "мастерская",
      scripts: ["observatory.js", "dilemmas.js"],
      data: { projects: observatoryData(""), dilemmas: site.dilemmas?.advice ?? [] },
    })
  );
}

function buildSimple(name, file, footerLabel, extraMain = "") {
  const page = readMd(`pages/${name}.md`);
  const blocks = parseBlocks(page.body);
  attachHistory(page.rel, blocks);
  const main = `    <main class="wrap">
${pageHero(page.data, "")}
${extraMain}
      <section class="section">
        ${render(blocks)}
      </section>
    </main>`;
  write(file, layout({ title: page.data.title, description: page.data.description, current: file, main, footerLabel }));
  return { page, blocks };
}

function buildProjectsIndex() {
  const grid = `      <section class="section">
        <div class="grid-2 project-grid">
          ${projects.map((p) => projectCard(p, "")).join("\n          ")}
        </div>
      </section>`;
  buildSimple("projects", "projects.html", "проекты", grid);
}

function buildCase(p) {
  const d = p.data;
  const P = "../";
  const blocks = parseBlocks(p.body);
  attachHistory(p.rel, blocks);
  const lead = blocks[0]?.type === "p" ? blocks.shift() : null;
  const pl = pulseOf(d.id);
  const facts = list(d.facts);
  const pulseFact = pl.line
    ? `<div class="fact"><span>Пульс</span><span class="pulse-line">${sparkline(pl.weeks)}<span>${esc(pl.line)}${pl.live === true ? " · сайт открывается" : ""}</span></span></div>`
    : "";
  const mascots = d.mascots
    ? `<p class="mascot-row" aria-hidden="true">${["saturn-gold", "ufo", "fox", "satellite", "rocket", "comet"].map((m) => `<img src="${P}img/mt-${m}.png" alt="" />`).join("")}</p>`
    : "";
  const gallery = list(d.gallery)
    .map((g) => {
      const [img, alt] = pair(g);
      if (!fs.existsSync(path.join(root, "img", img))) warnings.push(`${d.id}: missing img/${img}`);
      return `<img src="${P}img/${img}" alt="${esc(alt)}" loading="lazy" />`;
    })
    .join("\n          ");
  const next = byId[d.next];
  const main = `    <main class="wrap">
      <section class="page-hero">
        <p class="kicker">${esc(d.kicker)}</p>
        <h1><span class="planet-badge planet-badge--${esc(d.planet ?? "gold")}" aria-hidden="true"></span>${esc(d.title)}</h1>
        ${mascots}
        ${lead ? `<p class="lead"${metaAttr(lead.meta)}>${inline(lead.text)}</p>` : ""}
        ${actionsHtml(list(d.links), P)}
      </section>

      <section class="section case">
        <div>
          ${render(blocks)}
          <div class="facts">
            ${pulseFact}
            ${facts.map((f) => { const [l, v] = labelValue(f); return `<div class="fact"><span>${esc(l)}</span>${inline(v)}</div>`; }).join("\n            ")}
          </div>
          ${authorshipHtml(d)}
        </div>
        <div class="gallery">
          ${gallery}
        </div>
      </section>
    </main>`;
  write(
    `projects/${d.id}.html`,
    layout({
      title: `${d.title} — ${site.brand}`,
      description: d.description ?? d.summary,
      depth: 1,
      current: "projects.html",
      main,
      footerLabel: d.title,
      footerLink: next ? { href: `projects/${next.data.id}.html`, label: `Следующий: ${next.data.title}` } : undefined,
    })
  );
}

function buildResume(about, home) {
  const plain = (blocks) =>
    render(JSON.parse(JSON.stringify(blocks, (k, v) => (k === "meta" ? undefined : v))));
  const items = projects
    .map((p) => {
      const d = p.data;
      const [, firstLink] = pair(list(d.links)[0] ?? "");
      const status = list(d.facts).map(labelValue).find(([l]) => l === "Статус")?.[1];
      return `<li><strong>${esc(d.title)}</strong> — ${inline(d.summary)}${status ? ` <em>${esc(status)}.</em>` : ""} ${firstLink ? `<a href="${firstLink}">${esc(firstLink.replace(/^https?:\/\//, ""))}</a>` : ""}</li>`;
    })
    .join("\n");
  const html = `<!doctype html>
<html lang="${site.lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Резюме — ${esc(site.brand)}</title>
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,650&family=Manrope:wght@400;600;700&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="css/style.css" />
  </head>
  <body class="resume">
    <main class="resume-sheet">
      <p class="no-print"><a href="index.html">← на сайт</a> · <button type="button" onclick="print()">Распечатать или сохранить PDF</button></p>
      <header>
        <h1>${esc(site.brand)}</h1>
        <p class="lead">${inline(about.page.data.lead)}</p>
        <p><a href="mailto:${site.email}">${site.email}</a> · <a href="${site.github}">${site.github.replace(/^https?:\/\//, "")}</a></p>
      </header>
      ${plain(about.blocks)}
      <h2>Проекты</h2>
      <ul>${items}</ul>
      <p class="muted">Подробнее и с кадрами — на сайте портфолио. Собрано ${ruDate(today)}.</p>
    </main>
  </body>
</html>
`;
  write("resume.html", html);
}

function buildMachineReadable(about) {
  const proj = projects.map((p) => {
    const d = p.data;
    const facts = Object.fromEntries(list(d.facts).map(labelValue));
    return {
      id: d.id,
      title: d.title,
      summary: d.summary,
      status: facts["Статус"] ?? list(d.chips).join(", "),
      stack: facts["Стек"] ?? null,
      authorship: d.authorship ?? null,
      links: list(d.links).map(pair).map(([label, url]) => ({ label, url })),
      pulse: pulse.projects?.[d.id] ?? null,
      text: p.body.trim(),
    };
  });
  const ai = {
    schema: "mashter-portfolio/1",
    generatedAt: new Date().toISOString(),
    person: { brand: site.brand, email: site.email, github: site.github, summary: about.page.data.lead },
    about: readMd("pages/about.md").body.trim(),
    projects: proj,
  };
  write("ai.json", JSON.stringify(ai, null, 1) + "\n");
  const md = [
    `# ${site.brand}`,
    "",
    `> ${about.page.data.lead}`,
    "",
    `Почта: ${site.email} · GitHub: ${site.github}`,
    "",
    "## Обо мне",
    "",
    ai.about.replace(/^:::\w*.*$|^\|\|\|$/gm, "").replace(/\n{3,}/g, "\n\n"),
    "",
    "## Проекты",
    "",
    ...proj.map((p) => `- **${p.title}** — ${p.summary} Статус: ${p.status}.${p.stack ? ` Стек: ${p.stack}.` : ""}${p.links[0] ? ` ${p.links[0].url}` : ""}`),
    "",
    "Полные данные, включая авторство и активность: ai.json",
    "",
  ].join("\n");
  write("llms.txt", md);
}

// ---------- run ----------

buildHome();
const about = buildSimple("about", "about.html", "обо мне");
buildSimple("contact", "contact.html", "связь");
buildProjectsIndex();
projects.forEach(buildCase);
buildResume(about);
buildMachineReadable(about);

fs.mkdirSync(path.join(root, "projects"), { recursive: true });
for (const [rel, content] of Object.entries(outputs)) fs.writeFileSync(path.join(root, rel), content);
saveHistory(historyFile, history);

console.log(`built ${Object.keys(outputs).length} files`);
for (const w of warnings) console.warn("warning:", w);
