import type { CSSProperties } from "react";
import { useProgress } from "@react-three/drei";
import type { Section } from "./sections";

/** Star anchors in % of the screen: two arcs that hug the island from both sides. */
const SPOTS: { x: number; y: number; side: "l" | "r" }[] = [
  { x: 7, y: 52, side: "l" },
  { x: 12.5, y: 64, side: "l" },
  { x: 6.5, y: 76, side: "l" },
  { x: 13, y: 88, side: "l" },
  { x: 94, y: 30, side: "r" },
  { x: 90, y: 44, side: "r" },
  { x: 94.5, y: 58, side: "r" },
  { x: 90.5, y: 72, side: "r" },
];

const CHAINS = [SPOTS.slice(0, 4), SPOTS.slice(4, 8)];

const nb = (s: string) => s.replace(/ — /g, "\u00a0— ");

export function Hero({ section, away }: { section: Section; away: boolean }) {
  const { active } = useProgress();
  const items = section.index ?? [];
  return (
    <div className={`hero${active ? "" : " is-ready"}${away ? " is-away" : ""}`}>
      <div className="hero-veil" aria-hidden />

      <header className="hero-head">
        <p className="hero-kicker">{section.kicker}</p>
        <h1 className="hero-title">
          <svg className="hero-orbit" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden>
            <path id="hero-orbit-path" d="M 4 30 A 96 22 0 1 0 196 30 A 96 22 0 1 0 4 30" />
            <circle r="2.2">
              <animateMotion dur="14s" repeatCount="indefinite">
                <mpath href="#hero-orbit-path" />
              </animateMotion>
            </circle>
          </svg>
          <span>{section.title}</span>
        </h1>
        {section.text.map((t) => (
          <p key={t} className="hero-lead">{nb(t)}</p>
        ))}
      </header>

      <svg className="hero-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {CHAINS.map((chain, i) => (
          <polyline key={i} points={chain.map((p) => `${p.x},${p.y}`).join(" ")} />
        ))}
      </svg>

      <ul className="hero-stars">
        {items.map((item, i) => {
          const spot = SPOTS[i % SPOTS.length];
          const style = { "--x": `${spot.x}%`, "--y": `${spot.y}%`, "--c": item.color ?? "#e8b9ff", "--d": i } as CSSProperties;
          return (
            <li key={item.title} className={`star star--${spot.side}`} style={style}>
              <i className="star-dot" aria-hidden />
              <div className="star-label">
                {item.href ? (
                  <a className="star-title" href={item.href} target="_blank" rel="noreferrer">
                    {item.title}
                    <span className="panel-go" aria-hidden>↗</span>
                  </a>
                ) : (
                  <b className="star-title">{item.title}</b>
                )}
                <span className="star-note">{item.note}</span>
              </div>
            </li>
          );
        })}
      </ul>

      {section.foot && (
        <footer className="hero-foot">
          <span className="scroll-mouse" aria-hidden><i /></span>
          <p>{nb(section.foot)}</p>
        </footer>
      )}
    </div>
  );
}
