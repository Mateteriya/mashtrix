import { Fragment, Suspense, useEffect, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor, Scroll, ScrollControls, useProgress } from "@react-three/drei";
import World, { goToSection } from "./World";
import { IS_OPEN, SECTIONS, type Lift } from "./sections";
import type { EscalatorDirection } from "./buildings/RegretRecyclingStation";
import { ControlsBar } from "./Controls";
import { MOODS } from "./Interior";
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

const external = (href: string) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

function Rich({ text: raw }: { text: string }) {
  const text = raw.replace(/ — /g, "\u00a0— ");
  const parts: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <a key={m.index} className="inline-link" href={m[2]} {...external(m[2])}>
        {m[1]}
      </a>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>;
}

function LiftBoard({ lift, direction, onLift }: { lift: Lift; direction: EscalatorDirection; onLift: (d: EscalatorDirection) => void }) {
  const side = lift[direction];
  return (
    <div className={`lift lift--${direction}`}>
      <div className="lift-switch" role="group" aria-label="Направление эскалатора">
        <button className={direction === "up" ? "is-on" : ""} onClick={() => onLift("up")}>
          <span className="lift-lamp lift-lamp--up" />
          вверх · в работе
        </button>
        <button className={direction === "down" ? "is-on" : ""} onClick={() => onLift("down")}>
          <span className="lift-lamp lift-lamp--down" />
          вниз · сделано
        </button>
      </div>
      <h3 className="lift-title" key={`t-${direction}`}>{side.title}</h3>
      <p className="lift-lead">{side.lead}</p>
      <ol className="lift-list" key={`l-${direction}`}>
        {side.items.map((item, i) => (
          <li key={item.title} style={{ animationDelay: `${i * 70}ms` }}>
            <strong>
              {item.href ? (
                <a className="inline-link" href={item.href} {...external(item.href)}>{item.title}</a>
              ) : (
                item.title
              )}
            </strong>
            <span>{item.note}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

interface PanelsProps {
  lift: EscalatorDirection;
  onLift: (d: EscalatorDirection) => void;
  inspect: boolean;
  onInspect: () => void;
  onEnter: () => void;
}

function Panels({ lift, onLift, inspect, onInspect, onEnter }: PanelsProps) {
  return (
    <>
      {SECTIONS.map((s, i) => (
        <section key={s.id} className={`panel-wrap panel-wrap--${s.side}${i === 0 ? " panel-wrap--hero" : ""}`} style={{ top: `${i * 100}vh` }}>
          <article className={`panel${i === 0 ? " panel--hero" : ""}${s.lift ? " panel--lift" : ""}${inspect ? " is-away" : ""}`}>
            {i > 0 && (
              <button className="panel-inspect" onClick={onInspect} title="Свернуть описание и рассмотреть здание" aria-label="Рассмотреть здание">
                <svg viewBox="0 0 16 16" aria-hidden>
                  <path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5" />
                  <circle cx="8" cy="8" r="1.6" />
                </svg>
              </button>
            )}
            <p className="panel-kicker">
              <span className="panel-num">{String(i + 1).padStart(2, "0")}</span>
              {s.kicker}
            </p>
            <h2 className={i === 0 ? "panel-title panel-title--hero" : "panel-title"}>{s.title}</h2>
            {s.text.map((t, j) => (
              <p key={j} className="panel-text"><Rich text={t} /></p>
            ))}
            {s.index && (
              <ul className="panel-index">
                {s.index.map((item) => (
                  <li key={item.title}>
                    {item.href ? (
                      <a href={item.href} {...external(item.href)}>
                        {item.title}
                        <span className="panel-go" aria-hidden>↗</span>
                      </a>
                    ) : (
                      <b>{item.title}</b>
                    )}
                    <span>{item.note}</span>
                  </li>
                ))}
              </ul>
            )}
            {s.lift && <LiftBoard lift={s.lift} direction={lift} onLift={onLift} />}
            {s.links && (
              <div className="panel-links">
                {s.links.map((l) => (
                  <a key={l.href} href={l.href} {...external(l.href)}>
                    {l.label}
                    {l.href.startsWith("http") && <span className="panel-go" aria-hidden>↗</span>}
                  </a>
                ))}
              </div>
            )}
            {s.door && (
              <button className="panel-enter" onClick={onEnter}>
                Войти в дом
              </button>
            )}
            {(s.foot || i === 0) && (
              <div className="panel-foot">
                {s.foot && <p><Rich text={s.foot} /></p>}
                {i === 0 && (
                  <span className="scroll-cue" aria-hidden>
                    <span className="scroll-mouse"><i /></span>
                  </span>
                )}
              </div>
            )}
          </article>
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
              <Panels lift={lift} onLift={setLift} inspect={inspect || inside} onInspect={() => setInspect(true)} onEnter={enter} />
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
