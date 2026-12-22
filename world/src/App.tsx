import { Fragment, Suspense, useEffect, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { Scroll, ScrollControls, useProgress } from "@react-three/drei";
import World, { goToSection } from "./World";
import { IS_OPEN, SECTIONS, type Lift } from "./sections";
import type { EscalatorDirection } from "./buildings/RegretRecyclingStation";

const NAV: Record<string, string> = {
  intro: "начало",
  about: "обо мне",
  projects: "проекты",
  now: "в работе",
  contact: "связь",
};

const external = (href: string) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

function Rich({ text }: { text: string }) {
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
}

function Panels({ lift, onLift, inspect, onInspect }: PanelsProps) {
  return (
    <>
      {SECTIONS.map((s, i) => (
        <section key={s.id} className={`panel-wrap panel-wrap--${s.side}`} style={{ top: `${i * 100}vh` }}>
          <article className={`panel${s.lift ? " panel--lift" : ""}${inspect ? " is-away" : ""}`}>
            {i > 0 && (
              <button className="panel-inspect" onClick={onInspect} title="Свернуть описание и рассмотреть здание">
                рассмотреть
              </button>
            )}
            <p className="panel-kicker">{s.kicker}</p>
            <h2 className={i === 0 ? "panel-title panel-title--hero" : "panel-title"}>{s.title}</h2>
            {s.text.map((t, j) => (
              <p key={j} className="panel-text"><Rich text={t} /></p>
            ))}
            {s.lift && <LiftBoard lift={s.lift} direction={lift} onLift={onLift} />}
            {s.links && (
              <div className="panel-links">
                {s.links.map((l) => (
                  <a key={l.href} href={l.href} target={l.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer">
                    {l.label}
                  </a>
                ))}
              </div>
            )}
            {i === 0 && <p className="scroll-cue">Прокрутите вниз</p>}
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
  const active = SECTIONS[index]?.id ?? "intro";

  useEffect(() => setInspect(false), [index]);
  useEffect(() => {
    if (!inspect) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setInspect(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspect]);
  return (
    <>
      <Canvas dpr={[1, 1.75]} camera={{ position: [0, 11, 20], fov: 42, near: 0.1, far: 200 }} gl={{ antialias: true, powerPreference: "high-performance" }}>
        <Suspense fallback={null}>
          <ScrollControls pages={SECTIONS.length} damping={0.22}>
            <World onSection={setIndex} active={active} lift={lift} onLift={setLift} inspect={inspect} />
            <Scroll html style={{ width: "100vw" }}>
              <Panels lift={lift} onLift={setLift} inspect={inspect} onInspect={() => setInspect(true)} />
            </Scroll>
          </ScrollControls>
        </Suspense>
      </Canvas>

      <header className="topbar">
        <button className="brand" onClick={() => goToSection("intro")}>
          <img src="./favicon.png" alt="" />
          Mashter
        </button>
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
      </header>
      {inspect && (
        <div className="inspect-bar">
          <span>
            <b>Тяните — повернуть, колесо — ближе</b>
            <small>Кнопки на зданиях нажимаются по-настоящему</small>
          </span>
          <button onClick={() => setInspect(false)}>Вернуть описание</button>
        </div>
      )}
      <Loader />
    </>
  );
}
