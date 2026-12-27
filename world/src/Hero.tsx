import { useProgress } from "@react-three/drei";
import { Constellation, type Spot } from "./Constellation";
import type { Section } from "./sections";

interface Props {
  section: Section;
  away: boolean;
  onExhibit?: (id: string) => void;
}

/** Star anchors in % of the screen: two arcs that hug the island from both sides. */
const SPOTS: Spot[] = [
  { x: 6.39, y: 48.36, side: "l" },
  { x: 1.94, y: 60.06, side: "l" },
  { x: 5.39, y: 70.02, side: "l" },
  { x: 2.61, y: 81.24, side: "l" },
  { x: 69.35, y: 19.34, side: "r", scale: 0.91 },
  { x: 98.22, y: 40.52, side: "r" },
  { x: 98.33, y: 12.48, side: "r" },
  { x: 91.62, y: 85.4, side: "r" },
];

const CHAINS = [[0, 1, 2, 3], [4, 5, 6, 7]];

export const nb = (s: string) => s.replace(/ — /g, "\u00a0— ");

export function Hero({ section, away, onExhibit }: Props) {
  const { active } = useProgress();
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

      <Constellation items={section.index ?? []} spots={SPOTS} chains={CHAINS} store="mashter.stars.v6" onExhibit={onExhibit} />

      {section.foot && (
        <footer className="hero-foot">
          <span className="scroll-mouse" aria-hidden><i /></span>
          <p>{nb(section.foot)}</p>
        </footer>
      )}
    </div>
  );
}
