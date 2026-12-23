import { useEffect, useState, type ReactNode } from "react";

function usePressed() {
  const [pressed, setPressed] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const down = (e: KeyboardEvent) => setPressed((s) => (s.has(e.code) ? s : new Set(s).add(e.code)));
    const up = (e: KeyboardEvent) =>
      setPressed((s) => {
        if (!s.has(e.code)) return s;
        const n = new Set(s);
        n.delete(e.code);
        return n;
      });
    const clear = () => setPressed(new Set());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);
  return pressed;
}

function Key({ code, children, wide = false, pressed }: { code: string; children: ReactNode; wide?: boolean; pressed: Set<string> }) {
  return <kbd className={`keycap${wide ? " keycap--wide" : ""}${pressed.has(code) ? " is-down" : ""}`}>{children}</kbd>;
}

function Mouse({ kind }: { kind: "drag" | "wheel" }) {
  return (
    <svg className={`mouse-icon mouse-icon--${kind}`} viewBox="0 0 24 32" aria-hidden="true">
      <rect x="4" y="2" width="16" height="26" rx="8" />
      <line x1="12" y1="2" x2="12" y2="12" />
      {kind === "wheel" ? <rect className="mouse-wheel" x="10.5" y="6" width="3" height="5" rx="1.5" /> : <path className="mouse-drag" d="M1 30 L-4 30 M23 30 L28 30" />}
    </svg>
  );
}

function Pinch() {
  return (
    <svg className="mouse-icon" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="9" cy="9" r="3" />
      <circle cx="19" cy="19" r="3" />
      <path d="M4 4 L7 7 M24 24 L21 21" />
    </svg>
  );
}

function Hint({ children, label }: { children: ReactNode; label: string }) {
  return (
    <span className="hint">
      <span className="hint-keys">{children}</span>
      <span className="hint-label">{label}</span>
    </span>
  );
}

export type ControlsMode = "inspect" | "inside" | "focus";

export function ControlsBar({ mode, title, note, action, onAction }: { mode: ControlsMode; title: string; note?: string; action: string; onAction: () => void }) {
  const p = usePressed();
  return (
    <div className="controls-bar" role="region" aria-label="Управление">
      <div className="controls-head">
        <b>{title}</b>
        {note && <small>{note}</small>}
      </div>
      <div className="controls-hints">
        {mode === "inspect" && (
          <>
            <Hint label="облететь">
              <Mouse kind="drag" />
              <Key code="ArrowLeft" pressed={p}>←</Key>
              <Key code="ArrowRight" pressed={p}>→</Key>
            </Hint>
            <Hint label="ближе · дальше">
              <Mouse kind="wheel" />
              <Pinch />
              <Key code="KeyW" pressed={p}>W</Key>
              <Key code="KeyS" pressed={p}>S</Key>
            </Hint>
            <Hint label="вращать">
              <Key code="KeyA" pressed={p}>A</Key>
              <Key code="KeyD" pressed={p}>D</Key>
            </Hint>
          </>
        )}
        {mode === "inside" && (
          <>
            <Hint label="оглядеться">
              <Mouse kind="drag" />
            </Hint>
            <Hint label="ходить">
              <span className="wasd">
                <Key code="KeyW" pressed={p}>W</Key>
                <span className="wasd-row">
                  <Key code="KeyA" pressed={p}>A</Key>
                  <Key code="KeyS" pressed={p}>S</Key>
                  <Key code="KeyD" pressed={p}>D</Key>
                </span>
              </span>
              <Mouse kind="wheel" />
            </Hint>
            <Hint label="поворот">
              <Key code="KeyQ" pressed={p}>Q</Key>
              <Key code="KeyE" pressed={p}>E</Key>
            </Hint>
          </>
        )}
        {mode === "focus" && (
          <>
            <Hint label="свет: своя кнопка, горящая — выключить">
              <span className="dot-key" />
            </Hint>
            <Hint label="тумблеры справа">
              <span className="toggle-key" />
            </Hint>
            <Hint label="отойти">
              <Mouse kind="drag" />
            </Hint>
          </>
        )}
        <Hint label={mode === "inside" ? "выйти" : "назад"}>
          <Key code="Escape" wide pressed={p}>Esc</Key>
        </Hint>
      </div>
      <button className="controls-action" onClick={onAction}>{action}</button>
    </div>
  );
}
