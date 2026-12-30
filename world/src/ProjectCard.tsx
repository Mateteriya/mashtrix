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
    note: "Проект в работе, публичной версии пока нет.",
    shots: [["wantom-ideas", "Мечтастер: выбор идеи"], ["wantom-modes", "Режимы"], ["wantom-topics", "Тематики профиля"]],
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

export const hasCard = (id?: string) => !!id && id in CARDS;

export function ProjectCard({ id, mobile, onClose }: { id: string; mobile: boolean; onClose: () => void }) {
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
