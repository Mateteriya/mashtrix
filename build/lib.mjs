// Minimal frontmatter + markdown tooling. No dependencies on purpose:
// the portfolio must build with plain Node on any machine.

export function splitFrontmatter(text) {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const m = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: src };
  return { data: parseYamlSubset(m[1]), body: m[2] };
}

// Supports: `key: value`, `key:` + `  - item` lists, `key:` + `  sub: value` maps.
export function parseYamlSubset(src) {
  const data = {};
  let current = null;
  for (const raw of src.split("\n")) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    const indented = /^\s+/.test(raw);
    const line = raw.trim();
    if (indented && current) {
      if (line.startsWith("- ")) {
        if (!Array.isArray(data[current])) data[current] = [];
        data[current].push(scalar(line.slice(2)));
      } else {
        const i = line.indexOf(":");
        if (i > 0) {
          if (typeof data[current] !== "object" || Array.isArray(data[current])) data[current] = {};
          data[current][line.slice(0, i).trim()] = scalar(line.slice(i + 1));
        }
      }
      continue;
    }
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim();
    current = key;
    data[key] = value === "" ? "" : scalar(value);
  }
  return data;
}

function scalar(v) {
  const s = v.trim();
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s.replace(/^["'](.*)["']$/, "$1");
}

export function pair(s) {
  const i = String(s).lastIndexOf(" | ");
  return i < 0 ? [String(s), ""] : [s.slice(0, i).trim(), s.slice(i + 3).trim()];
}

export function labelValue(s) {
  const i = String(s).indexOf(":");
  return i < 0 ? ["", String(s)] : [s.slice(0, i).trim(), s.slice(i + 1).trim()];
}

export const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
      const ext = /^https?:/.test(href);
      return `<a href="${href}"${ext ? ' target="_blank" rel="noreferrer"' : ""}>${t}</a>`;
    });
}

// Block tree: paragraphs, headings, lists and fenced `:::kind args` containers.
export function parseBlocks(body) {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  return parseLines(lines);
}

function parseLines(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { i++; continue; }
    const fence = t.match(/^:::(\w+)\s*(.*)$/);
    if (fence) {
      let depth = 1;
      const inner = [];
      i++;
      while (i < lines.length) {
        const s = lines[i].trim();
        if (/^:::\w+/.test(s)) depth++;
        else if (s === ":::") { depth--; if (depth === 0) break; }
        inner.push(lines[i]);
        i++;
      }
      i++;
      const kind = fence[1];
      if (kind === "cols") {
        const parts = [[]];
        let d = 0;
        for (const l of inner) {
          const s = l.trim();
          if (/^:::\w+/.test(s)) d++;
          else if (s === ":::") d--;
          if (d === 0 && s === "|||") parts.push([]);
          else parts[parts.length - 1].push(l);
        }
        out.push({ type: "cols", cols: parts.map(parseLines) });
      } else {
        out.push({ type: kind, arg: fence[2], children: parseLines(inner), raw: inner.join("\n").trim() });
      }
      continue;
    }
    const h = t.match(/^(#{2,3})\s+(.*)$/);
    if (h) { out.push({ type: "h", level: h[1].length, text: h[2] }); i++; continue; }
    if (t.startsWith("- ")) {
      const items = [];
      while (i < lines.length && lines[i].trim().startsWith("- ")) { items.push(lines[i].trim().slice(2)); i++; }
      out.push({ type: "list", items });
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,3}\s|- |:::|\|\|\|)/.test(lines[i].trim())) {
      para.push(lines[i].trim());
      i++;
    }
    out.push({ type: "p", text: para.join(" ") });
  }
  return out;
}

export function blockText(b) {
  if (b.type === "p" || b.type === "h") return b.text;
  if (b.type === "list") return b.items.join("\n");
  if (b.cols) return b.cols.flat().map(blockText).join("\n");
  return b.raw ?? "";
}
