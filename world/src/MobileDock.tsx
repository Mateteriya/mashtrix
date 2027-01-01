import { useEffect, useRef, useState } from "react";
import { SECTIONS } from "./sections";
import { resetView } from "./ViewHandle";
import { goToSection, stepSection } from "./World";

const Arrow = ({ d }: { d: string }) => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

/** Bottom bar on phones: previous and next section, the list of sections and the full-screen view. */
export function MobileDock({ index, names, onFull }: { index: number; names: Record<string, string>; onFull: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open]);
  const name = (i: number) => names[SECTIONS[i].id] ?? SECTIONS[i].id;
  const last = index === SECTIONS.length - 1;
  return (
    <div className="dock" ref={box}>
      {open && (
        <nav className="dock-menu" aria-label="Разделы острова">
          {SECTIONS.map((s, i) => (
            <button key={s.id} type="button" className={i === index ? "is-on" : ""} data-frame={s.id} onClick={() => { setOpen(false); goToSection(s.id); }}>
              <i>{String(i + 1).padStart(2, "0")}</i>
              {name(i)}
            </button>
          ))}
        </nav>
      )}
      <div className="dock-row">
        <div className="dock-nav">
          <button type="button" className="dock-home" aria-label="В начало" title="В начало" onClick={() => { resetView(); goToSection("intro"); }}>
            <Arrow d="M4 10.5 10 5l6 5.5V16H4z" />
          </button>
          <button type="button" className="dock-step" disabled={index === 0} aria-label="Предыдущий раздел" onClick={() => stepSection(-1)}>
            <Arrow d="M12 4l-6 6 6 6" />
          </button>
          <button type="button" className="dock-now" data-frame={SECTIONS[index].id} aria-expanded={open} aria-label={`${name(index)}, раздел ${index + 1} из ${SECTIONS.length}. Все разделы`} onClick={() => setOpen((v) => !v)}>
            <b>{name(index)}</b>
            <small>{index + 1} из {SECTIONS.length} <Arrow d={open ? "M5 8l5 5 5-5" : "M5 12l5-5 5 5"} /></small>
          </button>
          <button type="button" className="dock-step dock-step--next" disabled={last} aria-label="Следующий раздел" onClick={() => stepSection(1)}>
            <Arrow d="M8 4l6 6-6 6" />
          </button>
        </div>
        <button type="button" className="dock-full" aria-label="Остров на весь экран" onClick={onFull}>
          <Arrow d="M3 7.5V3h4.5M12.5 3H17v4.5M17 12.5V17h-4.5M7.5 17H3v-4.5" />
          <span>весь экран</span>
        </button>
      </div>
    </div>
  );
}
