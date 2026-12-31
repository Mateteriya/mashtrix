import { useEffect, useRef, type CSSProperties } from "react";
import { URLS } from "./sections";
import "./projectCard.css";

interface Card {
  title: string;
  kind: string;
  color: string;
  lead: string;
  facts: string[];
  note: string;
  shots: [string, string][];
  open?: { label: string; href: string; desktopOnly?: boolean };
  code?: string;
}

const CARDS: Record<string, Card> = {
  protext: {
    title: "ProText", kind: "Офлайн-редактор", color: "#3dffb0",
    lead: "Заметки, код, таблицы и картинки в одном окне. Данные хранятся на компьютере.",
    facts: ["У каждой строки своя история: когда появилась и сколько раз менялась", "Контексты, папки, поиск и резервные копии", "Открывает Word, Excel, PDF и архивы"],
    note: "Редактор рассчитан на экран компьютера.",
    shots: [["protext-notes", "Заметки и текстовый редактор"], ["protext-table", "Таблицы"], ["protext-cover", "Окно ProText"]],
    open: { label: "Открыть ProText", href: URLS.protext, desktopOnly: true },
    code: URLS.protextCode,
  },
  wantom: {
    title: "wantom", kind: "Списки желаний", color: "#ff5f8f",
    lead: "Бережные списки подарков. Если идей нет, помогает Мечтастер.",
    facts: ["Гость отмечает интерес к подарку без жёсткой брони", "Мечтастер подбирает идеи через простые выборы", "Профиль с тем, что актуально сейчас, и анонимные вопросы"],
    note: "Короткое демо: профиль, один список и Мечтастер. Изменения хранятся в браузере до перезагрузки.",
    shots: [["wantom-ideas", "Мечтастер: выбор идеи"], ["wantom-modes", "Режимы"], ["wantom-topics", "Тематики профиля"]],
    open: { label: "Открыть демо", href: "./wantom/index.html" },
  },
  cosmos: {
    title: "Cosmos of Hopes", kind: "Новогодний мир", color: "#7cc4ff",
    lead: "Можно нарисовать шар с желанием, повесить его на общую ёлку и встретить Новый год с друзьями на расстоянии.",
    facts: ["Редактор шара: рисунок, цвет, эффекты и желание", "Общая ёлка с желаниями других людей", "Комнаты для совместного праздника"],
    note: "Сайт сделан к Новому 2026 году. Готовлю обновление к следующему сезону.",
    shots: [["cosmos-home", "Главная страница"], ["cosmos-create", "Редактор шара"], ["cosmos-rooms", "Комнаты"]],
    open: { label: "Открыть сайт", href: URLS.cosmos },
    code: URLS.cosmosCode,
  },
  studio: {
    title: "Музыкальный редактор", kind: "Студия внутри Up&Down", color: "#2ff3d0",
    lead: "В этой студии я собрала звуки и музыку игры Up&Down. Инструменты синтезируются прямо в браузере.",
    facts: ["Клавиатура на 49 клавиш и девять инструментов", "Запись слоями, барабаны и секвенсор", "Готовый звук можно сразу поставить в игру"],
    note: "Как открыть: в главном меню игры трижды нажмите на заголовок «Up&Down» или подержите значок звука.",
    shots: [["updown-menu", "Главное меню Up&Down"]],
    open: { label: "Открыть Up&Down", href: URLS.updown },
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
  return id === "minigames" ? <Sealed onClose={onClose} /> : <CardView id={id} mobile={mobile} onClose={onClose} />;
}

function CardView({ id, mobile, onClose }: { id: string; mobile: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const c = CARDS[id];
  const quiet = mobile && c.open?.desktopOnly;
  return (
    <dialog ref={ref} className="pcard" style={{ "--c": c.color } as CSSProperties} aria-label={c.title} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}
      onKeyDown={(e) => e.stopPropagation()}>
      <button className="pcard-x" aria-label="Закрыть" onClick={() => ref.current?.close()}>×</button>
      <div className="pcard-in">
        <div className="pcard-shots">
          {c.shots.map(([f, alt]) => (
            <a key={f} href={`./gallery/${f}.jpg`} target="_blank" rel="noreferrer"><img src={`./gallery/${f}.jpg`} alt={alt} /></a>
          ))}
        </div>
        <div className="pcard-body">
          <p className="pcard-kind">{c.kind}{c.shots.length > 1 && " · листайте снимки"}</p>
          <h2>{c.title}</h2>
          <p>{c.lead}</p>
          <ul>{c.facts.map((f) => <li key={f}>{f}</li>)}</ul>
          <p className="pcard-note">{c.note}</p>
          <div className="pcard-acts">
            {c.open && <a className={quiet ? "" : "is-main"} href={c.open.href} target="_blank" rel="noreferrer">{quiet ? "Всё равно открыть" : c.open.label} ↗</a>}
            {c.code && <a href={c.code} target="_blank" rel="noreferrer">Код на GitHub</a>}
          </div>
        </div>
      </div>
    </dialog>
  );
}
