import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useOverlay } from "./Overlay";
import { isArrange } from "./layout";
import { isMobile } from "./mobile";
import { playCue } from "./audio/cues";
import { ALL_LAYERS, FULL, setLayers, setLevel, setPower, toggleLayer, useWakeState, WAKE_STEPS } from "./wake";
import { activateWake } from "./wakeLight";

const PRESETS = [
  { name: "Сон", mask: 0 },
  { name: "Спокойно", mask: 0b0011 },
  { name: "Всё", mask: ALL_LAYERS },
];

/** Rough share of the island's drawing cost for each layer. */
const COST = [1, 1, 3, 1.5];

function useFps(active: boolean) {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let frames = 0;
    let from = performance.now();
    let prev = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      frames++;
      if (now - from >= 1500) {
        const cur = Math.round((frames * 1000) / (now - from));
        if (prev) setFps(Math.max(prev, cur));
        prev = cur;
        frames = 0;
        from = now;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      setFps(0);
    };
  }, [active]);
  return fps;
}

/** Shows the next step of waking the island and opens the light controls. */
export function WakePanel() {
  const { layers, power, next, manual } = useWakeState();
  const overlay = useOverlay<HTMLDivElement>("wake", "Пробуждение острова");
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState(false);
  const before = useRef(layers);
  const box = useRef<HTMLDivElement>(null);
  const fps = useFps(open);
  const step = next >= 0 ? WAKE_STEPS[next] : null;
  const lit = WAKE_STEPS.filter((_, i) => layers & (1 << i)).length;
  const load = COST.reduce((sum, c, i) => sum + (layers & (1 << i) ? c : 0), 0) / COST.reduce((a, b) => a + b, 0);

  useEffect(() => {
    const was = before.current;
    before.current = layers;
    if (layers !== ALL_LAYERS || was === ALL_LAYERS || manual) {
      setDone(false);
      return;
    }
    setDone(true);
    const id = window.setTimeout(() => setDone(false), 3200);
    return () => clearTimeout(id);
  }, [layers, manual]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  const act = (fn: () => void) => () => { if (!isArrange()) fn(); };
  const slow = fps > 0 && fps < 35 && (layers & 0b1100) !== 0;

  return (
    <div className={`wake-panel${step || done ? "" : " is-compact"}`} role="group" aria-label="Пробуждение острова" {...overlay}>
      <div className="wake-row" ref={box}>
        <button
          type="button"
          className="wake-open"
          aria-expanded={open}
          aria-label="Управление светом острова"
          title="Управление светом острова"
          onClick={act(() => setOpen((v) => !v))}
        >
          <span className="wake-dots" aria-hidden>
            {WAKE_STEPS.map((s, i) => (
              <i key={s.id} className={layers & (1 << i) ? "is-on" : i === next ? "is-next" : ""} style={{ color: s.color }} />
            ))}
          </span>
          {isMobile() ? <span>Свет</span> : !step && !done && <span>Свет острова</span>}
          <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden className={open ? "is-open" : ""}>
            <path d="M2.5 7.5 6 4l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {step ? (
          <>
            <button type="button" className="wake-next" key={step.id} onClick={act(() => activateWake(step.id))}>
              {step.hint}
            </button>
            <button type="button" className="wake-all" onClick={act(() => setLevel(FULL))}>
              включить всё
            </button>
          </>
        ) : done ? (
          <span className="wake-next">Остров проснулся</span>
        ) : null}

        {open && (
          <div className="wake-dash" role="dialog" aria-label="Свет острова">
            <div className="wake-dash-head">
              <b>Свет острова</b>
              <span>{lit} из {FULL}</span>
            </div>
            <div className="wake-presets">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  className={layers === p.mask ? "is-on" : ""}
                  aria-pressed={layers === p.mask}
                  onClick={() => {
                    playCue("panel.lever", { on: p.mask > layers });
                    setLayers(p.mask);
                  }}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="wake-layers">
              {WAKE_STEPS.map((s, i) => {
                const on = (layers & (1 << i)) !== 0;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="switch"
                    aria-checked={on}
                    className={`wake-layer${on ? " is-on" : ""}`}
                    style={{ "--c": s.color } as CSSProperties}
                    onClick={() => {
                      playCue("panel.lever", { on: !on });
                      toggleLayer(i);
                    }}
                  >
                    <i className="wake-orb" aria-hidden />
                    <span>
                      <b>{s.name}</b>
                      <small>{s.about}</small>
                    </span>
                    <i className="wake-switch" aria-hidden />
                  </button>
                );
              })}
            </div>
            <label className="wake-power">
              <span>Яркость</span>
              <input
                type="range"
                min={25}
                max={100}
                value={Math.round(power * 100)}
                disabled={!layers}
                onChange={(e) => setPower(Number(e.target.value) / 100)}
                style={{ "--p": `${((power - 0.25) / 0.75) * 100}%` } as CSSProperties}
              />
              <output>{Math.round(power * 100)}%</output>
            </label>
            <div className="wake-load">
              <span>Нагрузка</span>
              <i><b style={{ width: `${8 + load * 92}%` }} /></i>
            </div>
            {slow && (
              <button type="button" className="wake-hint" onClick={() => setLayers(layers & 0b0011 || 0b0011)}>
                Кажется, устройству тяжело. Оставить спокойный свет?
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
