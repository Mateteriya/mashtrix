import { Fragment, useState, type ReactNode } from "react";
import { Constellation, type Spot } from "./Constellation";
import { useOverlay } from "./Overlay";
import type { Section } from "./sections";
import type { EscalatorDirection } from "./buildings/RegretRecyclingStation";

const external = (href: string) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

/** A loose zigzag down the text column: dots alternate between two lanes. */
const lane = (n: number, top: number, bottom: number): Spot[] =>
  Array.from({ length: n }, (_, i) => ({
    x: i % 2 ? 17 : 7.5,
    y: top + ((bottom - top) * i) / Math.max(1, n - 1),
    side: "l" as const,
  }));

/** Hand-placed by the author on the dark side of the lighthouse, the last star above the roof. */
const ROUTE: Spot[] = [
  { x: 6.3, y: 92.6, side: "l" },
  { x: 2.1, y: 79.4, side: "l" },
  { x: 3.6, y: 70.5, side: "l" },
  { x: 8, y: 61.1, side: "l" },
  { x: 2.6, y: 48.7, side: "l" },
  { x: 9.5, y: 39.8, side: "l" },
  { x: 3.9, y: 29.7, side: "l" },
  { x: 14.4, y: 24.2, side: "l" },
  { x: 9.8, y: 16.5, side: "l" },
  { x: 34.1, y: 11, side: "l" },
];
/** Where the return path turns back towards the first star, right below the lighthouse. */
const ROUTE_RETURN: Spot = { x: 45, y: 87, side: "l" };

const route = (n: number): Spot[] => {
  if (n <= ROUTE.length) return ROUTE.slice(0, n);
  return Array.from({ length: n }, (_, i) => ({ x: i % 2 ? 10 : 3.6, y: 90 - (78 * i) / (n - 1), side: "l" as const }));
};

const chainOf = (n: number) => [Array.from({ length: n }, (_, i) => i)];

/** 3D objects the return path bends around, on top of the page labels. */
const ROUTE_AVOID = ["lighthouse", "saturn"];

function Rich({ text: raw }: { text: string }) {
  const text = raw.replace(/ — /g, "\u00a0— ");
  const parts: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <a key={m.index} className="inline-link" href={m[2]} {...external(m[2])}>
        {m[1]}
      </a>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>;
}

function MailLink({ href, label }: { href: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(label);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* clipboard may be blocked */ }
  };
  return (
    <div className="scene-mail">
      <a href={href}><span className="gloss">{label}</span></a>
      <button className={copied ? "is-done" : ""} onClick={copy}>{copied ? "скопировано" : "копировать"}</button>
    </div>
  );
}

interface Props {
  section: Section;
  index: number;
  seen: boolean;
  away: boolean;
  lift: EscalatorDirection;
  onLift: (d: EscalatorDirection) => void;
  onInspect: () => void;
  onEnter: () => void;
  onExhibit?: (id: string) => void;
}

export function Scene({ section: s, index, seen, away, lift, onLift, onInspect, onEnter, onExhibit }: Props) {
  const head = useOverlay<HTMLElement>(`${s.id}.head`, `Описание: ${s.title}`);
  const foot = useOverlay<HTMLElement>(`${s.id}.foot`, `Ссылки: ${s.title}`);
  const liftSide = s.lift?.[lift];
  const stars = liftSide?.items ?? s.stars;
  const isRoute = !liftSide && s.starsLayout === "route";
  const ghost = isRoute && stars?.[stars.length - 1]?.ghost ? stars.length - 1 : -1;
  const chained = ghost >= 0 ? ghost : stars?.length ?? 0;
  const spots = !stars ? [] : liftSide ? lane(stars.length, 45, 88)
    : isRoute ? [...route(chained), ...(ghost >= 0 ? [ROUTE_RETURN] : [])]
    : lane(stars.length, 36, 83);
  const links = s.links ?? [];
  const mail = links.find((l) => l.href.startsWith("mailto:"));
  const rest = links.filter((l) => l !== mail);
  const linkRow = rest.length > 0 && (
    <div className="scene-links">
      {rest.map((l) => (
        <a key={l.href} href={l.href} {...external(l.href)}>
          {l.label}
          {l.href.startsWith("http") && <span className="panel-go" aria-hidden>↗</span>}
        </a>
      ))}
    </div>
  );

  return (
    <div className={`scene scene--${s.side} scene--${s.id}${isRoute ? " scene--route" : ""}${seen ? " is-in" : ""}${away ? " is-away" : ""}`}>
      <div className="scene-veil" aria-hidden />
      <div className="scene-sheet">

      <header className="scene-head" {...head}>
        <p className="scene-kicker">
          <span className="scene-num">{String(index + 1).padStart(2, "0")}</span>
          {s.kicker}
          <button className="scene-inspect" onClick={onInspect} title="Свернуть описание и рассмотреть здание" aria-label="Рассмотреть здание">
            <svg viewBox="0 0 16 16" aria-hidden>
              <path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5" />
              <circle cx="8" cy="8" r="1.6" />
            </svg>
          </button>
        </p>
        <h2 className="scene-title"><span className="gloss">{s.title}</span></h2>
        {s.text.map((t, j) => (
          <p key={j} className="scene-text"><Rich text={t} /></p>
        ))}
        {s.lift && liftSide && (
          <>
            <div className="scene-switch" role="group" aria-label="Направление эскалатора">
              <button className={lift === "up" ? "is-on" : ""} onClick={() => onLift("up")}>
                <span className="lift-lamp lift-lamp--up" />
                вверх · в работе
              </button>
              <button className={lift === "down" ? "is-on" : ""} onClick={() => onLift("down")}>
                <span className="lift-lamp lift-lamp--down" />
                вниз · сделано
              </button>
            </div>
            <p className="scene-text scene-text--lift" key={lift}>{liftSide.lead}</p>
          </>
        )}
        {mail && <MailLink href={mail.href} label={mail.label} />}
        {(!s.stars || isRoute) && linkRow}
        {s.door && (
          <button className="scene-door" onClick={onEnter}>
            <span>Войти в дом</span>
          </button>
        )}
      </header>

      {stars && (
        <Constellation
          key={liftSide ? lift : "stars"}
          items={stars}
          spots={spots}
          chains={chainOf(chained)}
          loops={ghost >= 0 ? [[chained - 1, ghost, 0]] : undefined}
          avoid={ROUTE_AVOID}
          store={`mashter.stars.v3.${s.id}${liftSide ? `-${lift}` : ""}`}
          onExhibit={onExhibit}
        />
      )}

      {s.stars && !isRoute && linkRow && <footer className="scene-foot" {...foot}>{linkRow}</footer>}
      </div>
    </div>
  );
}
