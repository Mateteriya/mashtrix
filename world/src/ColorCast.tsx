import { cycleMix, cycleShade, resetLandHue, useLandHue } from "./landHue";
import { isArrange } from "./layout";
import { playCue } from "./audio/cues";

const ShadeGlyph = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
    <circle cx="10" cy="10" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path d="M10 3.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor" />
  </svg>
);

const MixGlyph = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
    <circle cx="7.4" cy="10" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="12.6" cy="10" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M10 6.4c1.3.9 2 2.1 2 3.6s-.7 2.7-2 3.6c-1.3-.9-2-2.1-2-3.6s.7-2.7 2-3.6z" fill="currentColor" opacity="0.9" />
  </svg>
);

const NativeGlyph = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
    <ellipse cx="10" cy="11.2" rx="6.4" ry="3.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M10 4.2v3.2M7.2 6.1l1.4 1.6M12.8 6.1l-1.4 1.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

/** Glyphs that wash the island landscape in one shade or a mixed gradient. */
export function ColorCast() {
  const look = useLandHue();
  const tint = look.mode === "native" ? "#c9b6ff" : `#${look.a.getHexString()}`;
  const act = (fn: () => void) => () => {
    if (isArrange()) return;
    playCue("panel.button");
    fn();
  };
  return (
    <div className="color-cast" role="group" aria-label="Цвет ландшафта" style={{ ["--c" as string]: tint }}>
      <button
        type="button"
        className={look.mode === "shade" ? "is-on" : ""}
        aria-pressed={look.mode === "shade"}
        aria-label={look.mode === "shade" ? `Оттенок: ${look.label}. Следующий` : "Оттенок ландшафта"}
        title={look.mode === "shade" ? `Оттенок: ${look.label}` : "Оттенок ландшафта"}
        onClick={act(cycleShade)}
      >
        <ShadeGlyph />
      </button>
      <button
        type="button"
        className={look.mode === "mix" ? "is-on" : ""}
        aria-pressed={look.mode === "mix"}
        aria-label={look.mode === "mix" ? `Смесь: ${look.label}. Следующая` : "Смешанный цвет ландшафта"}
        title={look.mode === "mix" ? `Смесь: ${look.label}` : "Смешанный цвет"}
        onClick={act(cycleMix)}
      >
        <MixGlyph />
      </button>
      <button
        type="button"
        className={look.mode === "native" ? "is-on" : ""}
        aria-pressed={look.mode === "native"}
        aria-label="Свой цвет острова"
        title="Свой цвет острова"
        onClick={act(resetLandHue)}
      >
        <NativeGlyph />
      </button>
    </div>
  );
}
