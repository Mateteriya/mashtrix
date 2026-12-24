export type Vec3 = [number, number, number];
export type Edition = "studio" | "open";

export const EDITION: Edition = import.meta.env.VITE_EDITION === "open" ? "open" : "studio";
export const IS_OPEN = EDITION === "open";

export interface Link {
  label: string;
  href: string;
}

export interface LiftItem {
  title: string;
  note: string;
  href?: string;
}

export interface Lift {
  up: { title: string; lead: string; items: LiftItem[] };
  down: { title: string; lead: string; items: LiftItem[] };
}

export interface IndexItem {
  title: string;
  note: string;
  href?: string;
  color?: string;
  tint?: string;
}

export interface Section {
  id: string;
  kicker: string;
  title: string;
  /** Text supports inline links: [label](url) */
  text: string[];
  index?: IndexItem[];
  foot?: string;
  links?: Link[];
  lift?: Lift;
  door?: boolean;
  side: "left" | "right" | "center";
  camera: Vec3;
  target: Vec3;
}

export const URLS = {
  updown: "https://up2down.ru",
  updownCode: "https://github.com/Mateteriya/UpNDown",
  mult: "https://github.com/Mateteriya/Mult-terra",
  protext: "https://mateteriya.github.io/ProTextTest/",
  protextCode: "https://github.com/Mateteriya/ProTextTest",
  cosmos: "https://cosmos-of-hopes.vercel.app",
  cosmosCode: "https://github.com/Mateteriya/cosmos-of-hopes",
  github: "https://github.com/Mateteriya",
  mail: "mailto:mateteriya@gmail.com",
  resume: "./resume.html",
};

const RESUME: Link = { label: "Резюме", href: URLS.resume };

const UP_COMMON: LiftItem[] = [
  { title: "Путь Огненной Лошади", note: "калькулятор бацзы с истинным солнечным временем, амулет и 3D-монета" },
  { title: "Cosmos of Hopes к 2027", note: "даты, часовые пояса, права доступа", href: URLS.cosmos },
  { title: "Up&Down", note: "онлайн-стол и вход через Google", href: URLS.updown },
  { title: "wantom", note: "публичная витрина Мечтастера" },
];

const DOWN_COMMON: LiftItem[] = [
  { title: "Up&Down", note: "игра в браузере и спрятанная студия: около 23 тыс. строк", href: URLS.updown },
  { title: "Mult-terra", note: "редактор мультфильмов: шесть тем, экспорт GIF и видео", href: URLS.mult },
  { title: "ProText", note: "офлайн-редактор, где у каждой строки своя история", href: URLS.protext },
  { title: "Cosmos of Hopes", note: "шары желаний и комнаты к Новому 2026", href: URLS.cosmos },
  { title: "Эти 3D-здания", note: "карта квеста на год: маяк, обсерватория, станции" },
];

const LIFT: Lift = {
  up: {
    title: "Поднимается — в работе",
    lead: "Зелёная кнопка везёт наверх то, что строится сейчас.",
    items: IS_OPEN
      ? [...UP_COMMON, { title: "Экзамен ServiceDesk Plus", note: "ManageEngine, до Нового года" }, { title: "DREAMROOM", note: "главный замысел, своя страница" }]
      : [...UP_COMMON, { title: "Этот остров", note: "страницы проектов в их собственных стилях" }, { title: "DREAMROOM", note: "главный замысел, своя страница" }],
  },
  down: {
    title: "Спустилось — сделано",
    lead: "Оранжевая кнопка спускает то, что уже готово и работает.",
    items: IS_OPEN
      ? [...DOWN_COMMON, { title: "ADSelfService Plus", note: "сертификат ManageEngine" }]
      : [...DOWN_COMMON, { title: "Мечтастер", note: "созвездие-иллюминатор для подбора подарков в wantom" }],
  },
};

const INTRO = IS_OPEN
  ? "Днём — техподдержка ServiceDesk Plus. В остальное время делаю свои продукты — редакторы, игры, эксперименты."
  : "Делаю свои продукты — редакторы, игры, эксперименты.";

const INTRO_INDEX: IndexItem[] = [
  { title: "Up&Down", note: "карточная игра: онлайн и офлайн с ИИ", href: URLS.updown, color: "#ffd23f", tint: "#ff8f3f" },
  { title: "ProText", note: "многофункциональный редактор с удобным хранилищем", href: URLS.protext, color: "#3dffb0", tint: "#3de0ff" },
  { title: "Mult-terra", note: "редактор мультфильмов", href: URLS.mult, color: "#ff6ad5", tint: "#b98bff" },
  { title: "wantom", note: "списки желаний и оригинальный Мечтастер", color: "#ff5f8f", tint: "#ffb38a" },
  { title: "Cosmos of Hopes", note: "шары желаний к Новому году и удалённый Новый год", href: URLS.cosmos, color: "#7cc4ff", tint: "#c8a6ff" },
  { title: "Путь Огненной Лошади", note: "калькулятор бацзы и квест на год", color: "#ff7a2f", tint: "#ff3f6c" },
  { title: "Мини-игры", note: "несколько начатых, базово работают", color: "#c77dff", tint: "#ff7af0" },
  { title: "Музыкальный редактор", note: "удобный инструмент для персональной озвучки проектов", color: "#2ff3d0", tint: "#b4ff6a" },
];

const ABOUT = IS_OPEN
  ? [
      "Около года — техподдержка компании-интегратора ITSM-решений: заявки в ServiceDesk Plus, интеграции, лицензии, работа с вендором ManageEngine.",
      "Сертификат ManageEngine ADSelfService Plus. Свои продукты веду от замысла до запуска, код пишу с ИИ-ассистентами.",
    ]
  : [
      "Веду продукт целиком: замысел, правила, сценарии, интерфейс, звук, тестирование и запуск. Код пишу с ИИ-ассистентами — ставлю задачу, проверяю на живых экранах, довожу до рабочего.",
      "Ориентир один: вещи, с которыми тепло. Игра, в которой хочется остаться. Подарок, который угадали. Праздник, который встретили вместе.",
    ];

export const SECTIONS: Section[] = [
  {
    id: "intro",
    kicker: "Мастерская · игра и желания",
    title: "Mashter",
    text: [INTRO],
    index: INTRO_INDEX,
    foot: "Остров собран из моих 3D-объектов — прокрутка вниз проведёт по каждому.",
    side: "center",
    camera: [0, 10.6, 24.5],
    target: [0, 0.2, 0],
  },
  {
    id: "about",
    kicker: IS_OPEN ? "Маяк · обо мне" : "Маяк · как я делаю",
    title: "Ориентир",
    text: ABOUT,
    links: IS_OPEN ? [RESUME, { label: "GitHub", href: URLS.github }] : [{ label: "GitHub", href: URLS.github }],
    side: "right",
    camera: [-12.5, 5.2, 9],
    target: [-5.2, 2.8, 1],
  },
  {
    id: "projects",
    kicker: "Обсерватория · проекты",
    title: "Вселенная проектов",
    text: [
      `[Up&Down](${URLS.updown}) — карточная игра со спрятанной музыкальной студией и редактором аватарок.`,
      `[Mult-terra](${URLS.mult}) — редактор мультфильмов в браузере. [ProText](${URLS.protext}) — офлайн-редактор, где у каждой строки своя история.`,
      `wantom — списки желаний и Мечтастер. [Cosmos of Hopes](${URLS.cosmos}) — шары желаний к Новому году. Путь Огненной Лошади — калькулятор бацзы.`,
    ],
    links: [
      { label: "Код Up&Down", href: URLS.updownCode },
      { label: "Код Cosmos", href: URLS.cosmosCode },
      { label: "Все репозитории", href: URLS.github },
    ],
    side: "left",
    camera: [3.1, 2.4, 3.3],
    target: [0, 2.1, -4.5],
  },
  {
    id: "now",
    kicker: "Станция · эскалатор задач",
    title: "Что строится",
    text: [],
    lift: LIFT,
    side: "left",
    camera: [2.6, 2.5, 4.0],
    target: [5.2, 1, 0.3],
  },
  {
    id: "contact",
    kicker: "Остров спокойствия · связь",
    title: "Написать мне",
    text: IS_OPEN
      ? ["Ищу команду, где можно расти вместе, и условия, в которых на это хватает сил. По работе, по проекту — или просто если откликнулось."]
      : ["Про проекты, идеи и совместные эксперименты — пишите, отвечаю."],
    links: [
      { label: "mateteriya@gmail.com", href: URLS.mail },
      { label: "GitHub", href: URLS.github },
      ...(IS_OPEN ? [RESUME] : []),
    ],
    door: true,
    side: "left",
    camera: [7.5, 5.4, 12.5],
    target: [1.2, 0.9, 4.6],
  },
];
