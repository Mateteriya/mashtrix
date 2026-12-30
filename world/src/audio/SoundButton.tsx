import { useEffect, useId, useRef, useState } from "react";
import { getSoundSettings, setSoundSettings, subscribeSoundSettings, type SoundSettings } from "./engine";

/** Pulse Orb glyph from Up&Down. */
function PulseOrb({ muted, gradId }: { muted: boolean; gradId: string }) {
  return (
    <svg className="sound-btn__svg" viewBox="0 0 24 24" focusable="false" aria-hidden>
      <defs>
        <linearGradient id={`${gradId}-a`} x1="10%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#5eead4" />
          <stop offset="40%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#e879f9" />
        </linearGradient>
        <radialGradient id={`${gradId}-c`} cx="42%" cy="38%" r="62%">
          <stop offset="0%" stopColor="#c084fc" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#6d28d9" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#2e1065" stopOpacity="0.15" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="10" fill={`url(#${gradId}-c)`} opacity="0.42" />
      <path d="M10.2 7.2 6.4 10.2H4.2v3.6h2.2l3.8 3V7.2Z" fill={`url(#${gradId}-a)`} stroke="#67e8f9" strokeWidth="0.7" strokeLinejoin="round" />
      {muted ? (
        <path d="M14.2 9.2 19 14M19 9.2l-4.8 4.8" stroke="#fb7185" strokeWidth="1.65" strokeLinecap="round" />
      ) : (
        <>
          <path d="M14.6 9a3.6 3.6 0 0 1 0 6" fill="none" stroke={`url(#${gradId}-a)`} strokeWidth="1.65" strokeLinecap="round" />
          <path d="M16.8 7.2a6.2 6.2 0 0 1 0 9.6" fill="none" stroke="#c084fc" strokeWidth="1.4" strokeLinecap="round" opacity="0.95" />
          <circle cx="19.2" cy="12" r="1.15" fill="#22d3ee" className="sound-btn__pulse" />
        </>
      )}
    </svg>
  );
}

export function useSoundSettings(): SoundSettings {
  const [s, set] = useState(getSoundSettings);
  useEffect(() => subscribeSoundSettings(set), []);
  return s;
}

export function SoundButton() {
  const s = useSoundSettings();
  const [open, setOpen] = useState(false);
  const gradId = `po-${useId().replace(/:/g, "")}`;
  const box = useRef<HTMLDivElement>(null);
  const muted = !s.music && !s.sfx;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);

  return (
    <div className="sound" ref={box}>
      <button type="button" className={`sound-btn${muted ? " sound-btn--muted" : ""}${open ? " sound-btn--open" : ""}`} aria-expanded={open} title="Звук" aria-label="звук" onClick={() => setOpen((v) => !v)}>
        <span className="sound-btn__glyph">
          <PulseOrb muted={muted} gradId={gradId} />
        </span>
        <span className="sound-btn__label">звук</span>
      </button>
      {open && (
        <div className="sound-menu" role="group" aria-label="Звук">
          <label className="sound-row">
            <span>Музыка</span>
            <input type="checkbox" checked={s.music} onChange={(e) => setSoundSettings({ music: e.target.checked })} />
            <i aria-hidden />
          </label>
          <label className="sound-row">
            <span>Звуки</span>
            <input type="checkbox" checked={s.sfx} onChange={(e) => setSoundSettings({ sfx: e.target.checked })} />
            <i aria-hidden />
          </label>
          <p className="sound-note">Музыка живёт в домике: снаружи слышна через стены, у пульта ею управляет тумблер.</p>
        </div>
      )}
    </div>
  );
}
