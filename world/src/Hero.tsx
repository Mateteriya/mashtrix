import { useProgress } from "@react-three/drei";
import { Constellation, type Spot } from "./Constellation";
import type { Section } from "./sections";

/** Star anchors in % of the screen: two arcs that hug the island from both sides. */
const SPOTS: Spot[] = [
  { x: 7, y: 52, side: "l" },
  { x: 12.5, y: 64, side: "l" },
  { x: 6.5, y: 76, side: "l" },
  { x: 13, y: 88, side: "l" },
  { x: 94, y: 30, side: "r" },
  { x: 90, y: 44, side: "r" },
  { x: 94.5, y: 58, side: "r" },
  { x: 90.5, y: 72, side: "r" },
];

const CHAINS = [[0, 1, 2, 3], [4, 5, 6, 7]];

export const nb = (s: string) => s.replace(/ — /g, "\u00a0— ");

export function Hero({ section, away }: { section: Section; away: boolean }) {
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

      <Constellation items={section.index ?? []} spots={SPOTS} chains={CHAINS} store="mashter.stars.v1" />

      {section.foot && (
        <footer className="hero-foot">
          <span className="scroll-mouse" aria-hidden><i /></span>
          <p>{nb(section.foot)}</p>
        </footer>
      )}
    </div>
  );
}
