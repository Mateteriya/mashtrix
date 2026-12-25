import { Suspense, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor, Scroll, ScrollControls, useProgress } from "@react-three/drei";
import World, { goToSection } from "./World";
import { IS_OPEN, SECTIONS } from "./sections";
import type { EscalatorDirection } from "./buildings/RegretRecyclingStation";
import { ControlsBar } from "./Controls";
import { MOODS } from "./Interior";
import { Hero } from "./Hero";
import { Scene } from "./Scene";
import { SoundButton, useSoundSettings } from "./audio/SoundButton";
import { installAudioUnlock, setSoundSettings } from "./audio/engine";
import { startMusic } from "./audio/music";

const NAV: Record<string, string> = {
  intro: "начало",
  about: "обо мне",
  projects: "проекты",
  now: "в работе",
  contact: "связь",
};

const MAX_DPR = Math.min(1.5, window.devicePixelRatio || 1);

interface PanelsProps {
  index: number;
  seen: number;
  lift: EscalatorDirection;
  onLift: (d: EscalatorDirection) => void;
  inspect: boolean;
  onInspect: () => void;
  onEnter: () => void;
}

function Panels({ index, seen, lift, onLift, inspect, onInspect, onEnter }: PanelsProps) {
  return (
    <>
      {SECTIONS.map((s, i) => (
        <section key={s.id} className="hero-wrap" style={{ top: `${i * 100}vh` }}>
          {i === 0 ? (
            <Hero section={s} away={inspect} />
          ) : (
            <Scene
              section={s}
              index={i}
              seen={seen >= i || index === i}
              away={inspect}
              lift={lift}
              onLift={onLift}
              onInspect={onInspect}
              onEnter={onEnter}
            />
          )}
        </section>
      ))}
    </>
  );
}

function Loader() {
  const { progress, active } = useProgress();
  return (
    <div className={`loader${active ? "" : " is-done"}`}>
      <div className="loader-ring" />
      <p>Остров поднимается из воды · {Math.round(progress)}%</p>
    </div>
  );
}

export default function App() {
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState(0);
  const [lift, setLift] = useState<EscalatorDirection>("up");
  const [inspect, setInspect] = useState(false);
  const [inside, setInside] = useState(false);
  const [mood, setMood] = useState(0);
  const [focus, setFocus] = useState(false);
  const [switches, setSwitches] = useState([true, true, true]);
  const sound = useSoundSettings();
  useEffect(() => {
    startMusic();
    return installAudioUnlock();
  }, []);
  const [dpr, setDpr] = useState(() => Math.min(1.25, MAX_DPR));
  const active = SECTIONS[index]?.id ?? "intro";
  const enter = () => {
    setInspect(false);
    setInside(true);
  };

  useEffect(() => {
    setInspect(false);
    setInside(false);
    setSeen((v) => Math.max(v, index));
  }, [index]);
  useEffect(() => {
    if (!inside) setFocus(false);
  }, [inside]);
  useEffect(() => {
    if (!inspect && !inside) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (focus) return setFocus(false);
      setInspect(false);
      setInside(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspect, inside, focus]);
  const moodName = mood >= 0 ? MOODS[mood].name : "выключен";
  return (
    <>
      <Canvas dpr={dpr} camera={{ position: [0, 11, 20], fov: 42, near: 0.1, far: 200 }} gl={{ antialias: false, powerPreference: "high-performance", stencil: false }}>
        <PerformanceMonitor
          ms={1500}
          iterations={6}
          bounds={() => [40, 1000]}
          flipflops={Infinity}
          onDecline={() => setDpr((d) => Math.max(1, d - 0.25))}
        />
        <Suspense fallback={null}>
          <ScrollControls pages={SECTIONS.length} damping={0.22}>
            <World
              onSection={setIndex}
              active={active}
              lift={lift}
              onLift={setLift}
              inspect={inspect}
              inside={inside}
              mood={mood}
              onMood={setMood}
              focus={focus}
              onFocus={setFocus}
              onEnter={enter}
              switches={[...switches, sound.music]}
              onSwitch={(i) => (i === 3 ? setSoundSettings({ music: !sound.music }) : setSwitches((s) => s.map((v, j) => (j === i ? !v : v))))}
            />
            <Scroll html style={{ width: "100vw" }}>
              <Panels index={index} seen={seen} lift={lift} onLift={setLift} inspect={inspect || inside} onInspect={() => setInspect(true)} onEnter={enter} />
            </Scroll>
          </ScrollControls>
        </Suspense>
      </Canvas>

      <header className="topbar">
        <button className="brand" onClick={() => goToSection("intro")}>
          <img src="./favicon.png" alt="" />
          Mashter
        </button>
        <div className="topbar-right">
        <nav className="dots" aria-label="Разделы острова">
          {SECTIONS.map((s, i) => (
            <button key={s.id} className={i === index ? "dot is-active" : "dot"} onClick={() => goToSection(s.id)} title={s.kicker}>
              <span>{NAV[s.id] ?? s.id}</span>
            </button>
          ))}
          {IS_OPEN && (
            <a className="dot dot--link" href="./resume.html">
              <span>резюме</span>
            </a>
          )}
        </nav>
        <SoundButton />
        </div>
      </header>
      {inspect && (
        <ControlsBar mode="inspect" title="Свободный облёт" note="Кнопки на зданиях нажимаются по-настоящему" action="Вернуть описание" onAction={() => setInspect(false)} />
      )}
      {inside && !focus && (
        <ControlsBar mode="inside" title={`Остров спокойствия · свет: ${moodName}`} note="Кнопки пульта работают и издалека, «+» над пультом приближает. Вывески и конверт кликаются" action="Выйти наружу" onAction={() => setInside(false)} />
      )}
      {inside && focus && (
        <ControlsBar mode="focus" title={`Пульт · свет: ${moodName}`} action="Отойти" onAction={() => setFocus(false)} />
      )}
      <Loader />
    </>
  );
}
