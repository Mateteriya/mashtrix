import { useEffect, useRef, useState, type CSSProperties } from "react";
import { URLS } from "./sections";
import "./projectCard.css";

interface Card {
  title: string;
  kind: string;
  color: string;
  tint: string;
  lead: string;
  facts: string[];
  note: string;
  shots: [string, string][];
  live: string;
  open?: { label: string; href: string; desktopOnly?: boolean };
  code?: string;
}

const CARDS: Record<string, Card> = {
  updown: {
    title: "Up&Down", kind: "Карточная игра", color: "#ffd166", tint: "#ff8f3f",
    lead: "Можно сыграть партию в браузере, офлайн или онлайн.",
    facts: ["Стол с козырем и валетами", "Партия с людьми или с игрой", "Внутри спрятана музыкальная студия"],
    note: "Стол открыт прямо здесь.",
    shots: [["updown-menu", "Главное меню Up&Down"]],
    live: URLS.updown,
    open: { label: "Открыть отдельно", href: URLS.updown },
    code: URLS.updownCode,
  },
  multterra: {
    title: "Mult-terra", kind: "Редактор мультфильмов", color: "#ff7af0", tint: "#b98bff",
    lead: "В браузере можно нарисовать кадр и собрать короткий мультфильм.",
    facts: ["Рисунок прямо на холсте", "Несколько тем оформления", "Экспорт GIF и видео"],
    note: "Редактор открыт прямо здесь.",
    shots: [],
    live: URLS.mult,
    open: { label: "Открыть отдельно", href: URLS.mult },
  },
  protext: {
    title: "ProText", kind: "Офлайн-редактор", color: "#3dffb0", tint: "#3de0ff",
    lead: "Заметки, код, таблицы и картинки в одном окне. Данные хранятся на компьютере.",
    facts: ["У каждой строки своя история: когда появилась и сколько раз менялась", "Контексты, папки, поиск и резервные копии", "Открывает Word, Excel, PDF и архивы"],
    note: "Редактор рассчитан на экран компьютера.",
    shots: [["protext-notes", "Заметки и текстовый редактор"], ["protext-table", "Таблицы"], ["protext-cover", "Окно ProText"]],
    live: URLS.protext,
    open: { label: "Открыть отдельно", href: URLS.protext, desktopOnly: true },
    code: URLS.protextCode,
  },
  wantom: {
    title: "wantom", kind: "Списки желаний", color: "#ff5f8f", tint: "#ffb38a",
    lead: "Бережные списки подарков. Если идей нет, помогает Мечтастер.",
    facts: ["Гость отмечает интерес к подарку без жёсткой брони", "Мечтастер подбирает идеи через простые выборы", "Профиль с тем, что актуально сейчас, и анонимные вопросы"],
    note: "Короткое демо: профиль, один список и Мечтастер. Изменения хранятся в браузере до перезагрузки.",
    shots: [["wantom-ideas", "Мечтастер: выбор идеи"], ["wantom-modes", "Режимы"], ["wantom-topics", "Тематики профиля"]],
    live: "./wantom/index.html#/app/mechtaster",
    open: { label: "Открыть демо", href: "./wantom/index.html#/app/mechtaster" },
  },
  cosmos: {
    title: "Cosmos of Hopes", kind: "Новогодний мир", color: "#7cc4ff", tint: "#c8a6ff",
    lead: "Можно нарисовать шар с желанием, повесить его на общую ёлку и встретить Новый год с друзьями на расстоянии.",
    facts: ["Редактор шара: рисунок, цвет, эффекты и желание", "Общая ёлка с желаниями других людей", "Комнаты для совместного праздника"],
    note: "Сайт сделан к Новому 2026 году. Готовлю обновление к следующему сезону.",
    shots: [["cosmos-home", "Главная страница"], ["cosmos-create", "Редактор шара"], ["cosmos-rooms", "Комнаты"]],
    live: URLS.cosmos,
    open: { label: "Открыть отдельно", href: URLS.cosmos },
    code: URLS.cosmosCode,
  },
  studio: {
    title: "Музыкальный редактор", kind: "Студия внутри Up&Down", color: "#2ff3d0", tint: "#b4ff6a",
    lead: "В этой студии я собрала звуки и музыку игры Up&Down. Инструменты синтезируются прямо в браузере.",
    facts: ["Клавиатура на 49 клавиш и девять инструментов", "Запись слоями, барабаны и секвенсор", "Готовый звук можно сразу поставить в игру"],
    note: "Студия спрятана в игре. В главном меню трижды нажмите на заголовок «Up&Down» или подержите значок звука.",
    shots: [["updown-menu", "Главное меню Up&Down"]],
    live: URLS.updown,
    open: { label: "Открыть Up&Down", href: URLS.updown },
  },
  spyself: {
    title: "SpySelf", kind: "Квест на год", color: "#ff7a2f", tint: "#ff3f6c",
    lead: "Квест на год: шпион за собой, Бацзы или свой путь.",
    facts: ["Можно смотреть прогноз и разбор дня", "Квест можно вести в своём темпе"],
    note: "Страница открыта прямо здесь.",
    shots: [],
    live: URLS.bazi,
    open: { label: "Открыть отдельно", href: URLS.bazi },
  },
};

const PIPS = [[-22, -22], [22, -22], [0, 0], [-22, 22], [22, 22]];

/** A sealed die: the games open on request. */
function Sealed({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} className="sealed" aria-label="Мини-игры по запросу" onClose={onClose}
      onClick={(e) => { if (!(e.target as Element).closest("a")) close(); }}
      onKeyDown={(e) => e.stopPropagation()}>
      <svg viewBox="-100 -100 200 200" aria-hidden>
        <defs>
          <linearGradient id="sealed-g" gradientUnits="userSpaceOnUse" x1="-60" y1="-60" x2="60" y2="60">
            <stop offset="0" stopColor="#c77dff" /><stop offset=".55" stopColor="#ff7af0" /><stop offset="1" stopColor="#ffd98a" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="url(#sealed-g)" strokeLinecap="round" strokeLinejoin="round">
          <circle className="sealed-orbit" r="88" strokeWidth="1.5" strokeDasharray="2 9 40 9" />
          <circle className="sealed-orbit sealed-orbit--in" r="74" strokeWidth="1" strokeDasharray="60 18 6 18" />
          <g className="sealed-die">
            <rect className="sealed-line" pathLength={1} x="-42" y="-42" width="84" height="84" rx="20" strokeWidth="4" fill="rgba(199,125,255,.12)" />
            {PIPS.map(([x, y], i) => <circle key={i} className="sealed-pip" cx={x} cy={y} r="5.5" fill="#ffd98a" stroke="none" style={{ animationDelay: `${0.5 + i * 0.09}s` }} />)}
            <path className="sealed-line sealed-lock" pathLength={1} d="M-11 -2v-8a11 11 0 0 1 22 0v8M-17 -2h34v24h-34zM0 8v5" strokeWidth="4" />
          </g>
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <g key={a} transform={`rotate(${a + 30})`}><path className="sealed-spark" d="M0 -66v-12M-6 -72h12" strokeWidth="2.5" /></g>
          ))}
        </g>
      </svg>
      <h2>Мини-игры</h2>
      <p className="sealed-tag">по запросу</p>
      <p>Пока держу их в мастерской. Напишите, и я покажу.</p>
      <a href={`${URLS.mail}?subject=${encodeURIComponent("Хочу посмотреть мини-игры")}`}>Запросить</a>
      <button onClick={close}>Закрыть</button>
    </dialog>
  );
}

export function ProjectCard({ id, mobile, onClose }: { id: string; mobile: boolean; onClose: () => void }) {
  if (id === "minigames") return <Sealed onClose={onClose} />;
  const card = CARDS[id];
  if (!card) return null;
  return <Visit card={card} mobile={mobile} onClose={onClose} />;
}

function Visit({ card: c, mobile, onClose }: { card: Card; mobile: boolean; onClose: () => void }) {
  const [about, setAbout] = useState(false);
  const [ready, setReady] = useState(false);
  const [late, setLate] = useState(false);
  const quiet = Boolean(mobile && c.open?.desktopOnly);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const timer = window.setTimeout(() => setLate(true), 8000);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, [onClose]);

  return (
    <div className="visit" style={{ "--c": c.color, "--c2": c.tint } as CSSProperties} role="dialog" aria-modal="true" aria-label={c.title} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" className="visit-scrim" aria-label="Закрыть" onClick={onClose} />
      <div className="visit-card">
        <header className="visit-head">
          <p className="visit-kicker">{c.kind}</p>
          <h2>{c.title}</h2>
          <button type="button" className="visit-close" onClick={onClose}>К острову</button>
        </header>
        {about ? (
          <div className="visit-body">
            <div className="visit-copy">
              <p className="visit-lead">{c.lead}</p>
              <ul className="visit-features">{c.facts.map((f) => <li key={f}><b>{f}</b></li>)}</ul>
              <p className="visit-now">{c.note}</p>
              <div className="visit-actions">
                <button type="button" className="visit-enter" onClick={() => setAbout(false)}>К вещи</button>
                {c.code && <a href={c.code} target="_blank" rel="noreferrer">Код на GitHub</a>}
              </div>
            </div>
            {c.shots.length > 0 && (
              <div className="visit-stage">
                <img className="visit-frame" src={`./gallery/${c.shots[0][0]}.jpg`} alt={c.shots[0][1]} />
              </div>
            )}
          </div>
        ) : (
          <div className="visit-body visit-body--live">
            <div className="visit-play">
              <div className="visit-livebar">
                <span>{quiet ? c.note : c.note}</span>
                <span>
                  <button type="button" className="visit-close" onClick={() => setAbout(true)}>О проекте</button>
                  {c.open && <> · <a href={c.open.href} target="_blank" rel="noreferrer">{quiet ? "Всё равно открыть" : c.open.label}</a></>}
                </span>
              </div>
              {!ready && <p className="visit-reply">{late ? "Если окно пустое, откройте проект отдельно." : `Открываю ${c.title}`}</p>}
              <iframe
                title={c.title}
                src={c.live}
                allow="autoplay; clipboard-read; clipboard-write; fullscreen"
                onLoad={() => setReady(true)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
