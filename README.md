# Маштрица

Остров: свои продукты про игру, желания и редакторы.

Сайт: https://mateteriya.github.io/mashtrix/

Страница репозитория показывает исходники. Сам остров открывается по ссылке выше и в блоке About справа.

## Проекты

| Проект | Что это | Где открыть |
| --- | --- | --- |
| Up&Down | карточная игра | [up2down.ru](https://up2down.ru) · [up2down.online](https://up2down.online) |
| Cosmos of Hopes | шары желаний к Новому году | [cosmos-of-hopes.vercel.app](https://cosmos-of-hopes.vercel.app) |
| Mult-terra | редактор мультфильмов | [mateteriya.github.io/Mult-terra](https://mateteriya.github.io/Mult-terra/) |
| ProText | офлайн-редактор | [mateteriya.github.io/ProTextTest](https://mateteriya.github.io/ProTextTest/) |
| wantom | списки желаний и Мечтастер | [демо](https://mateteriya.github.io/mashtrix/wantom/index.html) |

Остальной код: [github.com/Mateteriya](https://github.com/Mateteriya).

## Запустить у себя

Нужен Node.js.

Остров, мастерская без резюме:

```bash
cd world
npm install
npm run dev
```

Открыть [http://localhost:5190/](http://localhost:5190/).

Остров с резюме:

```bash
cd world
npm run dev:open
```

Открыть [http://localhost:5192/](http://localhost:5192/).

Текстовая версия:

```bash
npm run serve
```

Открыть [http://127.0.0.1:8781](http://127.0.0.1:8781).

## Тексты

Тексты лежат в `content/`. После правки:

```bash
npm run build
```

С пульсом проектов: `npm run update`. HTML руками не правится.
