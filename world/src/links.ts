import type { LayoutId } from "./layout";

type Listener = (id: string) => void;

const listeners = new Set<Listener>();

export interface LinkDef {
  id: string;
  from: LayoutId;
  to: LayoutId;
  color: string;
  rich: string;
  primary: boolean;
}

const NODES: LayoutId[] = ["lighthouse", "observatory", "station", "calm", "core", "library", "lab", "note", "plate"];

const TAG: Record<LayoutId, string> = {
  lighthouse: "light",
  observatory: "eye",
  station: "station",
  calm: "calm",
  core: "core",
  library: "library",
  lab: "lab",
  note: "note",
  plate: "plate",
  saturn: "saturn",
  planet: "planet",
};

const IDLE = ["#38bdf8", "#fbbf24", "#4ade80", "#fb923c", "#f472b6", "#7cffb2", "#22d3ee", "#c084fc", "#a78bfa", "#4db7ff", "#ff7ad9", "#ffe066", "#ff6bd6", "#7af0ff", "#60a5fa", "#f9a8d4", "#86efac", "#fdba74"];
const RICH = ["#00f0ff", "#ffbf00", "#39ff14", "#ff3b00", "#ff2ec8", "#00ffa8", "#2f6dff", "#b44dff", "#c084fc", "#2f6dff", "#ff2eb8", "#ffbf00", "#ff2ec8", "#00e5ff", "#2f6dff", "#ff2eb8", "#39ff14", "#ff3b00"];

const NAMED: Record<string, string> = {
  "lighthouse-observatory": "light-eye",
  "lighthouse-library": "light-library",
  "lab-lighthouse": "light-lab",
  "lab-station": "lab-station",
  "observatory-station": "station-eye",
  "core-library": "core-library",
  "core-observatory": "core-eye",
  "core-station": "core-station",
  "core-lab": "core-lab",
  "calm-lighthouse": "calm-light",
  "calm-core": "calm-core",
  "note-station": "note-station",
  "lab-plate": "plate-lab",
  "core-plate": "plate-core",
};

const PRIMARY_LOOK: Record<string, { color: string; rich: string }> = {
  "light-eye": { color: "#38bdf8", rich: "#00f0ff" },
  "light-library": { color: "#fbbf24", rich: "#ffbf00" },
  "light-lab": { color: "#4ade80", rich: "#39ff14" },
  "lab-station": { color: "#fb923c", rich: "#ff3b00" },
  "station-eye": { color: "#f472b6", rich: "#ff2ec8" },
  "core-library": { color: "#7cffb2", rich: "#7cffb2" },
  "core-eye": { color: "#22d3ee", rich: "#3d7bff" },
  "core-station": { color: "#c084fc", rich: "#b44dff" },
  "core-lab": { color: "#a78bfa", rich: "#c084fc" },
  "calm-light": { color: "#4db7ff", rich: "#4db7ff" },
  "calm-core": { color: "#ff7ad9", rich: "#ff7ad9" },
  "note-station": { color: "#ffe066", rich: "#ffbf00" },
  "plate-lab": { color: "#ff6bd6", rich: "#ff6bd6" },
  "plate-core": { color: "#7af0ff", rich: "#7af0ff" },
};

function pairKey(a: LayoutId, b: LayoutId) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function buildLinks(): LinkDef[] {
  const links: LinkDef[] = [];
  let n = 0;
  for (let i = 0; i < NODES.length; i++) {
    for (let j = i + 1; j < NODES.length; j++) {
      const from = NODES[i];
      const to = NODES[j];
      const key = pairKey(from, to);
      const id = NAMED[key] ?? `${TAG[from]}-${TAG[to]}`;
      const look = PRIMARY_LOOK[id];
      links.push({
        id,
        from,
        to,
        color: look?.color ?? IDLE[n % IDLE.length],
        rich: look?.rich ?? RICH[n % RICH.length],
        primary: Boolean(look),
      });
      n += 1;
    }
  }
  return links;
}

export const LINKS = buildLinks();
export const ALL_LINKS = LINKS.map((link) => link.id);
export const LINK_RICH = Object.fromEntries(LINKS.map((link) => [link.id, link.rich]));

export function pulseLink(id: string) {
  listeners.forEach((listener) => listener(id));
}

export function pulseAllLinks() {
  for (const id of ALL_LINKS) pulseLink(id);
}

export function onLinkPulse(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
