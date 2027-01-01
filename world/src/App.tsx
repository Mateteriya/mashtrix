import { Suspense, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor, Scroll, ScrollControls, useProgress } from "@react-three/drei";
import World, { goToSection } from "./World";
import { IS_OPEN, SECTIONS } from "./sections";
import { getPicked, getPose, getSelected, GROUND_IDS, isArrange, LAYOUT_LABEL, patchPose, resetLayout, saveLayoutToCode, setArrange, useLayoutVersion } from "./layout";
import { useOverlay } from "./Overlay";
import { resetView, ViewHandle } from "./ViewHandle";
import { WakePanel } from "./WakePanel";
import { ColorCast } from "./ColorCast";
import { FramePacer } from "./wakeLight";
import { MobileDock } from "./MobileDock";
import { ProjectCard } from "./ProjectCard";
import { isMobile, useMobile } from "./mobile";
import { recentlyRested } from "./wake";
import type { EscalatorDirection } from "./buildings/RegretRecyclingStation";
import { ControlsBar } from "./Controls";
import { MOODS } from "./Interior";
import { Hero } from "./Hero";
import { BrandMark } from "./TitleMarks";
import { Scene } from "./Scene";
import { SoundButton, useSoundSettings } from "./audio/SoundButton";
import { installAudioUnlock, setSoundSettings } from "./audio/engine";
import { startMusic } from "./audio/music";

const NAV: Record<string, string> = {
  intro: "начало",
  about: "обо мне",
  core: "связи",
  projects: "проекты",
  library: "навыки",
  now: "в работе",
  lab: "пробы",
  contact: "связь",
};

const PHONE = isMobile();
const MAX_DPR = Math.min(PHONE ? 2 : 1.5, window.devicePixelRatio || 1);
const MIN_DPR = PHONE ? Math.min(1.5, MAX_DPR) : 1;
const CAN_ARRANGE = import.meta.env.DEV && !IS_OPEN;

interface PanelsProps {
  index: number;
  seen: number;
  lift: EscalatorDirection;
  onLift: (d: EscalatorDirection) => void;
  inspect: boolean;
  onInspect: () => void;
  onEnter: () => void;
  onExhibit?: (id: string) => void;
}

function Panels({ index, seen, lift, onLift, inspect, onInspect, onEnter, onExhibit }: PanelsProps) {
  return (
    <>
      {SECTIONS.map((s, i) => (
        <section key={s.id} className={`hero-wrap${Math.abs(i - index) > 1 ? " is-far" : ""}`} style={{ top: `calc(var(--page, 100vh) * ${i})` }}>
          {i === 0 ? (
            <Hero section={s} away={inspect} onExhibit={onExhibit} />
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
              onExhibit={onExhibit}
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
  useLayoutVersion();
  const arranging = isArrange();
  const selected = getSelected();
  const picked = getPicked();
  const brand = useOverlay<HTMLButtonElement>("brand", "Mashter");
  const [saving, setSaving] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const saveCode = async () => {
    setSaving("busy");
    try {
      await saveLayoutToCode();
      setSaving("done");
    } catch {
      setSaving("fail");
    }
    setTimeout(() => setSaving("idle"), 2200);
  };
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
  const [dpr, setDpr] = useState(() => (PHONE ? MAX_DPR : Math.min(1.25, MAX_DPR)));
  const [lowerDpr] = useState(() => () => setDpr((d) => Math.max(MIN_DPR, d - 0.25)));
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
    if (!arranging) return;
    resetView();
    const onWheel = (e: WheelEvent) => {
      const item = getPicked();
      if (item) {
        e.preventDefault();
        item.zoom(e.deltaY > 0 ? 0.95 : 1.05);
        return;
      }
      const id = getSelected();
      if (!id) return;
      e.preventDefault();
      const pose = getPose(id);
      const max = id === "saturn" || id === "planet" ? 9 : 2.4;
      const min = id === "saturn" || id === "planet" ? 1.2 : 0.45;
      patchPose(id, { scale: Math.min(max, Math.max(min, pose.scale * (e.deltaY > 0 ? 0.94 : 1.06))) });
    };
    const onKey = (e: KeyboardEvent) => {
      const item = getPicked();
      if (item) {
        const px = e.shiftKey ? 1 : 6;
        if (e.key === "ArrowLeft") item.nudge(-px, 0);
        else if (e.key === "ArrowRight") item.nudge(px, 0);
        else if (e.key === "ArrowUp") item.nudge(0, -px);
        else if (e.key === "ArrowDown") item.nudge(0, px);
        else if (item.turn && (e.code === "KeyQ")) item.turn(-2);
        else if (item.turn && (e.code === "KeyE")) item.turn(2);
        else return;
        e.preventDefault();
        return;
      }
      const id = getSelected();
      if (!id) return;
      const step = e.shiftKey ? 0.08 : 0.28;
      const pose = getPose(id);
      if (!GROUND_IDS.has(id) && (e.key === "PageUp" || e.code === "KeyR")) patchPose(id, { y: pose.y + step });
      else if (!GROUND_IDS.has(id) && (e.key === "PageDown" || e.code === "KeyF")) patchPose(id, { y: pose.y - step });
      else if (e.key === "ArrowLeft") patchPose(id, { x: pose.x - step });
      else if (e.key === "ArrowRight") patchPose(id, { x: pose.x + step });
      else if (e.key === "ArrowUp") patchPose(id, { z: pose.z - step });
      else if (e.key === "ArrowDown") patchPose(id, { z: pose.z + step });
      else if (e.key === "q" || e.key === "Q" || e.key === "й" || e.key === "Й") patchPose(id, { yaw: pose.yaw - 0.08 });
      else if (e.key === "e" || e.key === "E" || e.key === "у" || e.key === "У") patchPose(id, { yaw: pose.yaw + 0.08 });
      else return;
      e.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, [arranging]);
  useEffect(() => {
    if (!inspect && !inside && !arranging) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (arranging) return setArrange(false);
      if (focus) return setFocus(false);
      setInspect(false);
      setInside(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspect, inside, focus, arranging]);
  const mobile = useMobile();
  const [card, setCard] = useState<string | null>(null);
  const full = () => {
    setInspect(true);
    // iPhone Safari has no page fullscreen; hiding the interface works everywhere.
    if (document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  };
  useEffect(() => {
    if (!mobile) return;
    if (!inspect) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      return;
    }
    const left = () => { if (!document.fullscreenElement) setInspect(false); };
    document.addEventListener("fullscreenchange", left);
    return () => document.removeEventListener("fullscreenchange", left);
  }, [inspect, mobile]);
  const moodName = mood >= 0 ? MOODS[mood].name : "выключен";
  return (
    <>
      <Canvas shadows frameloop="never" dpr={dpr} camera={{ position: [0, 11, 20], fov: 42, near: 0.1, far: 200 }} gl={{ antialias: false, powerPreference: "high-performance", stencil: false }}>
        <FramePacer onSlow={lowerDpr} />
        <PerformanceMonitor
          ms={1500}
          iterations={6}
          bounds={() => [40, 1000]}
          flipflops={Infinity}
          onDecline={() => { if (!recentlyRested()) setDpr((d) => Math.max(MIN_DPR, d - 0.25)); }}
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
              <Panels index={index} seen={seen} lift={lift} onLift={setLift} inspect={inspect || inside} onInspect={() => setInspect(true)} onEnter={enter} onExhibit={setCard} />
            </Scroll>
          </ScrollControls>
        </Suspense>
      </Canvas>

      <header className="topbar">
        <button className="brand" onClick={() => goToSection("intro")} aria-label="Mashter" {...brand}>
          <img src="./favicon.png" alt="" />
          <BrandMark text="Mashter" />
        </button>
        <div className="topbar-right">
        <nav className="dots" aria-label="Разделы острова">
          {SECTIONS.map((s, i) => (
            <button key={s.id} className={i === index ? "dot is-active" : "dot"} data-frame={s.id} onClick={() => goToSection(s.id)} title={s.kicker}>
              <span>{NAV[s.id] ?? s.id}</span>
            </button>
          ))}
          {IS_OPEN && (
            <a className="dot dot--link" href="./resume.html">
              <span>резюме</span>
            </a>
          )}
        </nav>
        {mobile && !inspect && !inside && <WakePanel />}
        <SoundButton />
        </div>
      </header>
      {card && <ProjectCard id={card} mobile={mobile} onClose={() => setCard(null)} />}
      {mobile && !inspect && !inside && <MobileDock index={index} names={NAV} onFull={full} />}
      {!mobile && !inspect && !inside && <ViewHandle raised={CAN_ARRANGE} onHome={() => { resetView(); goToSection("intro"); }} />}
      {!mobile && !inspect && !inside && !arranging && <WakePanel />}
      {!inspect && !inside && !(!mobile && arranging) && <ColorCast />}
      {CAN_ARRANGE && !mobile && !inspect && !inside && (
        <button type="button" className={`arrange-toggle${arranging ? " is-on" : ""}`} onClick={() => setArrange(!arranging)}>
          {arranging ? "Готово" : "Расстановка"}
        </button>
      )}
      {arranging && (
        <div className="arrange-bar">
          <span>
            <b>{selected ? LAYOUT_LABEL[selected] : picked ? picked.label : "Расстановка"}</b>
            <small>
              {selected && !GROUND_IDS.has(selected)
                ? "Тяните объект. Колесо — размер. Shift или Q/E — поворот. R/F — высота. Стрелки — точный сдвиг."
                : "Тяните здания, звёзды и надписи. Колесо — размер. Shift или Q/E — поворот. Стрелки — точный сдвиг."}
            </small>
          </span>
          <button type="button" onClick={() => resetLayout()}>Сбросить</button>
          <button type="button" className="arrange-save" disabled={saving === "busy"} onClick={saveCode}>
            {saving === "busy" ? "Сохраняю…" : saving === "done" ? "Сохранено" : saving === "fail" ? "Не сохранилось" : "Сохранить в код"}
          </button>
        </div>
      )}
      {inspect && (
        <ControlsBar mode="inspect" title="Свободный облёт" note="Кнопки на зданиях нажимаются по-настоящему" action={mobile ? "Закрыть" : "Вернуть описание"} onAction={() => setInspect(false)} />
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
