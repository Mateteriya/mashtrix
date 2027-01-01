export type Vec3 = [number, number, number];
export type Edition = "studio" | "open";

export const EDITION: Edition = import.meta.env.VITE_EDITION === "open" ? "open" : "studio";
export const IS_OPEN = EDITION === "open";

export interface Link {
  label: string;
  href: string;
}


export type LiftItem = IndexItem;

export interface Lift {
  up: { title: string; lead: string; items: LiftItem[] };
  down: { title: string; lead: string; items: LiftItem[] };
}

export interface IndexItem {
  title: string;
  note: string;
  href?: string;
  /** Opens the in-world project visit instead of leaving the island. */
  exhibit?: string;
  color?: string;
  tint?: string;
  /** Marks a star that opens or closes a chain. */
  accent?: boolean;
  /** A small unlabelled star on the return path from the last star to the first; the name shows on hover. */
  ghost?: boolean;
}

export interface Section {
  id: string;
  kicker: string;
  title: string;
  /** Text supports inline links: [label](url) */
  text: string[];
  index?: IndexItem[];
  /** Floating project stars beside the section text. */
  stars?: IndexItem[];
  /** "route" lays the stars out as a path beside the building instead of a column under the text. */
  starsLayout?: "lane" | "route";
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
  mult: "https://mateteriya.github.io/Mult-terra/",
  protext: "https://mateteriya.github.io/ProTextTest/",
  protextCode: "https://github.com/Mateteriya/ProTextTest",
  cosmos: "https://cosmos-of-hopes.vercel.app",
  cosmosCode: "https://github.com/Mateteriya/cosmos-of-hopes",
  bazi: "./bazi/index.html",
  github: "https://github.com/Mateteriya",
  mail: "mailto:mateteriya@gmail.com",
  resume: "./resume.html",
};

/** Neon pair per project: main colour and the tint its name flows into. */
const PAINT: Record<string, [string, string]> = {
  "Up&Down": ["#ffd23f", "#ff8f3f"],
  ProText: ["#3dffb0", "#3de0ff"],
  "Mult-terra": ["#ff6ad5", "#b98bff"],
  wantom: ["#ff5f8f", "#ffb38a"],
  "Мечтастер": ["#ff9ec7", "#ffd28a"],
  "Cosmos of Hopes": ["#7cc4ff", "#c8a6ff"],
  "Cosmos of Hopes к 2027": ["#7cc4ff", "#c8a6ff"],
  SpySelf: ["#ff7a2f", "#ff3f6c"],
  "Мини-игры": ["#c77dff", "#ff7af0"],
  "Музыкальный редактор": ["#2ff3d0", "#b4ff6a"],
  DREAMROOM: ["#ffb3f0", "#9d7bff"],
  "Этот остров": ["#ffe08a", "#2ff3d0"],
  "Эти 3D-здания": ["#ffe08a", "#2ff3d0"],
  "Экзамен ServiceDesk Plus": ["#9fd8ff", "#5d8bff"],
  "ADSelfService Plus": ["#9fd8ff", "#5d8bff"],
};

const EXHIBIT: Record<string, string> = {
  "Up&Down": "updown",
  "Mult-terra": "multterra",
  ProText: "protext",
  wantom: "wantom",
  "Мечтастер": "wantom",
  "Cosmos of Hopes": "cosmos",
  "Cosmos of Hopes к 2027": "cosmos",
  "Музыкальный редактор": "studio",
  "Мини-игры": "minigames",
  SpySelf: "spyself",
};

const paint = (items: IndexItem[]): IndexItem[] =>
  items.map((it) => ({
    ...it,
    exhibit: it.exhibit ?? EXHIBIT[it.title],
    ...(PAINT[it.title] ? { color: PAINT[it.title][0], tint: PAINT[it.title][1] } : {}),
  }));

const RESUME: Link = { label: "Резюме", href: URLS.resume };

const UP_COMMON: LiftItem[] = [
  { title: "SpySelf", note: "квест на год: шпион за собой, Бацзы или свой путь", href: URLS.bazi },
  { title: "Cosmos of Hopes к 2027", note: "даты, часовые пояса, права доступа", href: URLS.cosmos },
  { title: "Up&Down", note: "развиваю онлайн-стол", href: URLS.updown },
  { title: "wantom", note: "публичная витрина Мечтастера" },
];

const DOWN_COMMON: LiftItem[] = [
  { title: "Up&Down", note: "игра в браузере и спрятанная студия: около 23\u00a0тыс. строк", href: URLS.updown },
  { title: "Mult-terra", note: "редактор мультфильмов: шесть тем, экспорт GIF и видео", href: URLS.mult },
  { title: "ProText", note: "офлайн-редактор, где у каждой строки своя история", href: URLS.protext },
  { title: "Cosmos of Hopes", note: "шары желаний и комнаты к Новому 2026", href: URLS.cosmos },
  { title: "Эти 3D-здания", note: "карта квеста на год: маяк, обсерватория, станции" },
];

const LIFT: Lift = {
  up: {
    title: "Поднимается — в работе",
    lead: "Зелёная кнопка везёт наверх то, что строится сейчас.",
    items: paint(IS_OPEN
      ? [...UP_COMMON, { title: "Экзамен ServiceDesk Plus", note: "ManageEngine, до Нового года" }, { title: "DREAMROOM", note: "главный замысел, своя страница" }]
      : [...UP_COMMON, { title: "Этот остров", note: "страницы проектов в их собственных стилях" }, { title: "DREAMROOM", note: "главный замысел, своя страница" }]),
  },
  down: {
    title: "Спустилось — сделано",
    lead: "Оранжевая кнопка спускает то, что уже готово и работает.",
    items: paint(IS_OPEN
      ? [...DOWN_COMMON, { title: "ADSelfService Plus", note: "сертификат ManageEngine" }]
      : [...DOWN_COMMON, { title: "Мечтастер", note: "созвездие-иллюминатор для подбора подарков в wantom" }]),
  },
};

const INTRO = IS_OPEN
  ? "Днём — техподдержка ServiceDesk Plus. В остальное время делаю свои продукты с AI — редакторы, игры, эксперименты."
  : "Делаю свои продукты с AI — редакторы, игры, эксперименты.";

const INTRO_INDEX = paint([
  { title: "Up&Down", note: "карточная игра: онлайн и офлайн с ИИ", href: URLS.updown },
  { title: "ProText", note: "многофункциональный редактор с удобным хранилищем", href: URLS.protext },
  { title: "Mult-terra", note: "редактор мультфильмов", href: URLS.mult },
  { title: "wantom", note: "списки желаний и оригинальный Мечтастер" },
  { title: "Cosmos of Hopes", note: "шары желаний к Новому году и удалённый Новый год", href: URLS.cosmos },
  { title: "SpySelf", note: "квест на\u00a0год: шпион за\u00a0собой,\nБацзы или свой путь", href: URLS.bazi },
  { title: "Мини-игры", note: "короткая сборка дома" },
  { title: "Музыкальный редактор", note: "удобный инструмент для персональной озвучки проектов" },
]);

const PROJECT_STARS = paint([
  { title: "Up&Down", note: "карточная игра со спрятанной музыкальной студией и редактором аватарок", href: URLS.updown },
  { title: "Mult-terra", note: "редактор мультфильмов в браузере", href: URLS.mult },
  { title: "ProText", note: "офлайн-редактор, где у каждой строки своя история", href: URLS.protext },
  { title: "wantom", note: "списки желаний и оригинальный Мечтастер" },
  { title: "Cosmos of Hopes", note: "шары желаний к Новому году и удалённый Новый год", href: URLS.cosmos },
  { title: "SpySelf", note: "квест на год: шпион за собой, Бацзы или свой путь", href: URLS.bazi },
]);

const ABOUT = IS_OPEN
  ? [
      "Около года — техподдержка компании-интегратора ITSM-решений: заявки в ServiceDesk Plus, интеграции, лицензии, работа с вендором ManageEngine.",
      "Сертификат ManageEngine ADSelfService Plus. Свои продукты веду от замысла до запуска, код пишу с ИИ-ассистентами.",
    ]
  : [
      "Веду продукт целиком — от замысла до запуска. Код пишу с ИИ-ассистентами — ставлю задачу, проверяю на живых экранах, довожу до рабочего состояния.",
      "Ориентир один: вещи, с которыми тепло. Игра, в которой хочется остаться. Подарок, который угадали. Праздник, который встретили вместе.",
    ];

/** What making a product involves, drawn as stars beside the lighthouse; the stages mix in any order. */
const STAGES: IndexItem[] = [
  { title: "Замысел", note: "идея и концепция", color: "#ffd23f", tint: "#ffa52f", accent: true },
  { title: "Правила", note: "механика и логика", color: "#ff9a3d", tint: "#ff5c6c" },
  { title: "Сценарии", note: "пути пользователя", color: "#ff5fa2", tint: "#ff8ae0" },
  { title: "Интерфейс", note: "экраны и стиль, адаптивная вёрстка, фронтенд", color: "#c77dff", tint: "#8f7bff" },
  { title: "Данные", note: "бэкенд, Supabase, базы и авторизация", color: "#8f8bff", tint: "#5fa8ff" },
  { title: "Интеграции", note: "API: вход через Google, VK и Яндекс, Telegram, Jitsi", color: "#47d7ff", tint: "#3dffd0" },
  { title: "Мобильное", note: "Android-приложение, Telegram Mini App, push-уведомления", color: "#ff8fd8", tint: "#ffc38a" },
  { title: "Звук", note: "музыка и озвучка", color: "#6fb8ff", tint: "#b98bff" },
  { title: "Тестирование", note: "проверка на живых экранах", color: "#3dffb0", tint: "#2ff3d0" },
  { title: "Запуск", note: "деплой в продакшн: Vercel и серверы, домены, отклики", color: "#b4ff6a", tint: "#ffe45c", accent: true },
  { title: "Новый виток", note: "", color: "#e4f75a", tint: "#fff3b0", ghost: true },
];

export const SECTIONS: Section[] = [
  {
    id: "intro",
    kicker: "Мастерская · проекты",
    title: "МаштерИия",
    text: [INTRO],
    index: INTRO_INDEX,
    foot: "Остров собран из моих 3D-объектов — прокрутка вниз проведёт по каждому.",
    side: "center",
    camera: [16.5, 7.4, 18.5],
    target: [-0.4, -0.2, -1.2],
  },
  {
    id: "about",
    kicker: IS_OPEN ? "Маяк · обо мне" : "Маяк · как я делаю",
    title: "Ориентир",
    text: ABOUT,
    stars: STAGES,
    starsLayout: "route",
    links: IS_OPEN ? [RESUME, { label: "GitHub", href: URLS.github }] : [{ label: "GitHub", href: URLS.github }],
    side: "right",
    camera: [-12.5, 7.4, 9],
    target: [-5.2, 5.0, 1],
  },
  {
    id: "core",
    kicker: "Ядро данных · связи",
    title: "Связи",
    text: ["Здесь сходятся линии между зданиями. В моих проектах так же: игра, музыка и редакторы подпитывают друг друга."],
    side: "left",
    camera: [-15.6, 7.6, -7.2],
    target: [-9.2, 4.1, -2.4],
  },
  {
    id: "projects",
    kicker: "Обсерватория · проекты",
    title: "Вселенная проектов",
    text: ["Отсюда видны проекты, у каждого свой свет."],
    stars: PROJECT_STARS,
    links: [
      { label: "Код Up&Down", href: URLS.updownCode },
      { label: "Код Cosmos", href: URLS.cosmosCode },
      { label: "Все репозитории", href: URLS.github },
    ],
    side: "left",
    camera: [3.4, 4.7, 3.6],
    target: [0, 4.3, -4.5],
  },
  {
    id: "library",
    kicker: "Библиотека навыков · разум",
    title: "Навыки",
    text: ["Придумываю механику, собираю интерфейс, подключаю данные и пишу звук. Каждое умение выросло из конкретного проекта."],
    side: "left",
    camera: [14.4, 6.5, -1.2],
    target: [9.4, 4.5, -3.2],
  },
  {
    id: "now",
    kicker: "Станция · эскалатор задач",
    title: "Что строится",
    text: ["Наверх едет то, над чем я работаю сейчас, вниз спускается готовое."],
    lift: LIFT,
    side: "left",
    camera: [2.8, 4.8, 4.2],
    target: [5.2, 3.2, 0.3],
  },
  {
    id: "lab",
    kicker: "Лаборатория · опыт",
    title: "Пробы",
    text: ["Здесь живут эксперименты. На тёмной пластине в центре острова можно порисовать."],
    side: "right",
    camera: [-3.6, 6.2, 7.4],
    target: [-7.3, 3.2, 4.7],
  },
  {
    id: "contact",
    kicker: "Остров спокойствия · связь",
    title: "Написать мне",
    text: IS_OPEN
      ? ["Ищу команду, где можно расти вместе, и условия, в которых на это хватает сил. По работе, по проекту — или просто если откликнулось."]
      : ["Напишите мне о проекте, идее или совместном эксперименте."],
    links: [
      { label: "mateteriya@gmail.com", href: URLS.mail },
      { label: "GitHub", href: URLS.github },
      ...(IS_OPEN ? [RESUME] : []),
    ],
    door: true,
    side: "left",
    camera: [7.5, 7.6, 12.8],
    target: [1.2, 3.1, 4.6],
  },
];
