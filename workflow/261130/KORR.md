# KORR для Claude Code, 30.11, второй раунд

Правки Насти от 30.11. Защита 03.12, последняя проверка 02.12.
Правила репозитория: `AGENTS.md`. Сначала покажи план и дождись «да».

## Начало

- Первый раунд (#179) влит: PR #180. Новая ветка от свежего `master`: `ux-korr-3011-2`, один PR, не сливать. Номер Issue сверь в GitHub; если его нет, предложи создать.
- В рабочей копии есть незакоммиченные переносы и удаления в `workflow/` (папка `workflow/alt/`). Это не часть задачи: не откатывай и не включай в коммиты, при конфликте спроси Настю.
- `web/public/illustrations/check.webp` не закоммичен: добавить в этот PR.
- Подписи через `t()`, переводы `de.json` (простой немецкий) и `uk.json`. Ширины 390, 768, 1280, 1440 px, клик ≥ 44 px, контраст ≥ 4.5:1.
- Обновить e2e, добавить `web/e2e/korr-3011-2.spec.ts`, `docs/decisions.md`, `docs/readiness.md`. Перед PR зелёные lint, typecheck, test, test:e2e, build.
- Порядок: 1, 2, 4, 3. Пункт 3 самый крупный.

## 1. Выбор языка в боковом меню открывается вверх

`web/src/components/layout.tsx`, `AppShell`, `.side-nav`: `<LanguageSwitcher placement="up" />`.
Проверить на низком окне (1280×600), что весь список из 7 языков виден или прокручивается.

## 2. Картинка в блоке «Крайне важно!»

- `web/src/pages/app/RulesPage.tsx`, оранжевая карточка: картинка `check.webp` справа, как человечек в карточке «Почти всё под контролем» (`CabinetPages.tsx`). Заголовок и кнопка слева.
- Добавить `check` в `IllustrationName` (`components/Watercolor.tsx`), `alt=""`.
- Файл сейчас около 1,3 МБ: уменьшить примерно до 600 px, WebP с прозрачностью, до 150 КБ. Дописать в README об иллюстрациях.
- На 390 px картинка не перекрывает кнопку. На страницу правил не добавлять.

## 3. «Добавить к существующему делу» для своего письма

Где: `web/src/pages/app/CasePages.tsx`, блок `own-letter`, кнопка под «Открыть письмо».

Поведение:
- Кнопка открывает список незавершённых дел кабинета (кроме текущего). Выбор и подтверждение. Если дел нет, кнопка скрыта.
- Своё письмо (черновики, подтверждённые поля, события, сроки, сообщения) переезжает в выбранное дело одной транзакцией.
- Исходное дело удаляется. Если в нём уже есть письма ведомства, переезжает всё, и до подтверждения сайт об этом предупреждает.
- Название, ведомство и номер целевого дела не меняются. В его истории появляется запись о переносе.
- После переноса открывается целевое дело, письмо там видно и открывается.

Что учесть (проверь до плана):
- `Case.origin`: блок «Своё письмо» и ссылка на черновик сейчас показываются только при `origin === 'OUTGOING'`. Они должны работать и в деле с входящими письмами, в том числе для нескольких своих писем.
- `claims.service.getConfirmedOutgoing` требует `origin: 'OUTGOING'`, а `drafts.service.rebuildOutgoing` берёт последний черновик `TEMPLATE` дела. При нескольких своих письмах пересборка должна идти по конкретному черновику.
- Поля своего письма (`letterId: null`) не должны попасть в ответ на входящее письмо целевого дела и наоборот.
- E01: поля, черновики и название зашифрованы ключом дела. При переносе их нужно перешифровать ключом целевого дела (ключи приходят из запроса, при отсутствии 428). Старый ключ убрать так же, как при удалении дела. Открытый текст в базу не писать.
- Если без миграции базы не получается, остановись и спроси.
- Эндпоинт, например `POST /cases/:id/merge { targetCaseId }`: только свои дела (чужое: 404), завершённое целевое: `CASE_CLOSED`, повтор не ломает данные. Тесты API и e2e.

DE: «Zu einem bestehenden Vorgang hinzufügen». UK: «Додати до наявної справи». Предупреждения и подтверждения тоже перевести.

## 4. Тексты карточек «Всё о детях» и «Немецкий язык»

Файлы `content/important/cards.{ru,de,uk}.json`, 8 карточек с `draft: true` (7 детских и `german-teacher`).

- Заменить `text`, поставить `draft: false`, `checkedAt: "2026-11-30"`, заполнить `sources`, `title`, `german`, `keywords` не менять.
- В каждую из 8 карточек добавить `note`: RU «Черновик, команда ещё не проверила.», DE «Entwurf, vom Team noch nicht geprüft.», UK «Чернетка, команда ще не перевірила.» Проверь, что `note` читается после ссылок на источники (пробелы и точки).
- Поле `source` в начале JSON дополни: тексты этих 8 карточек 30.11 подготовил Claude, проверка командой впереди.
- Обновить тесты: `web/src/content/index.test.ts`, `web/e2e/storage-notice.spec.ts` (ждёт карточку-черновик).

### children-pregnancy
Источники: «AOK: план визитов в ведомства» https://www.aok.de/pk/magazin/cms/fileadmin/pk/baden-wuerttemberg/pdf/AOK-Familienglueck-Aemterfahrplan.pdf ; «Heidelberg: регистрация рождения» https://www.heidelberg.de/,Lds/-/Verfahrensbeschreibung/geburt-in-oeffentlicher-oder-privater-klinik-oder-einrichtung-dem-standesamt-melden/vbid108
- RU: На первом осмотре при беременности вам выдадут Mutterpass, берите его с собой к врачу и в роддом. Рождение регистрирует Standesamt по месту родов в течение недели. Клиника сама сообщает о родах, но документы родителей нужно передать вам. Заранее приготовьте паспорта, свидетельства о рождении родителей и, если вы в браке, свидетельство о браке.
- DE: Bei der ersten Vorsorge bekommen Sie den Mutterpass. Nehmen Sie ihn zum Arzt und zur Geburt mit. Die Geburt wird innerhalb einer Woche beim Standesamt am Geburtsort gemeldet. Die Klinik meldet die Geburt, die Unterlagen der Eltern geben Sie dort ab. Legen Sie Ausweise, Geburtsurkunden der Eltern und, wenn Sie verheiratet sind, die Heiratsurkunde bereit.
- UK: На першому огляді під час вагітності вам видадуть Mutterpass, беріть його до лікаря й на пологи. Народження реєструє Standesamt за місцем пологів протягом тижня. Клініка сама повідомляє про пологи, а документи батьків маєте передати ви. Заздалегідь приготуйте паспорти, свідоцтва про народження батьків і, якщо ви в шлюбі, свідоцтво про шлюб.

### children-register
Источники: «Bundesagentur für Arbeit: Kindergeld 2026» https://www.arbeitsagentur.de/vor-ort/datei/2025-42-kindergelderhoehung_ba258916.pdf ; «BMBFSFJ: выплаты семьям 2026» https://www.bmbfsfj.bund.de/resource/blob/256052/2b19e389612f4244069d5b1a686e82f8/einlegeblatt-leistungen-fuer-alleinerziehende-2026-data.pdf ; «Familienportal: Elterngeld» https://familienportal.de/familienportal/familienleistungen/elterngeld/faq/wie-kann-ich-elterngeld-beantragen--124762
- RU: Kindergeld в 2026 году составляет 259 € в месяц на ребёнка, заявление подают в Familienkasse. Задним числом его платят не больше чем за 6 месяцев. Elterngeld подают отдельно в Elterngeldstelle после рождения. Он выплачивается задним числом только за 3 месяца, поэтому не откладывайте. Право на выплаты зависит и от вашего вида на жительство.
- DE: Das Kindergeld beträgt 2026 monatlich 259 € pro Kind. Den Antrag stellen Sie bei der Familienkasse. Rückwirkend gibt es höchstens 6 Monate. Elterngeld beantragen Sie nach der Geburt extra bei der Elterngeldstelle. Es wird nur 3 Monate rückwirkend gezahlt. Ob Sie Anspruch haben, hängt auch von Ihrem Aufenthaltstitel ab.
- UK: Kindergeld у 2026 році становить 259 € на місяць на дитину, заяву подають до Familienkasse. Заднім числом його платять щонайбільше за 6 місяців. Elterngeld подають окремо до Elterngeldstelle після народження. Заднім числом він виплачується лише за 3 місяці, тому не зволікайте. Право на виплати залежить і від вашого дозволу на проживання.

### children-kita
Источники: «Bildungsserver: право на место в детсаду» https://www.bildungsserver.de/elementarbildung/rechtsanspruch-auf-kindertagesbetreuung-1850-de.html ; «Hamburg: заявление на уход за ребёнком» https://www.hamburg.de/service/info/111083193/n0/
- RU: С первого дня рождения ребёнок имеет право на место в Kita или у Tagesmutter (§ 24 SGB VIII). Конкретный садик это право не гарантирует. Куда подавать заявление, подскажет Jugendamt или город. Мест часто не хватает, поэтому записывайтесь заранее, за несколько месяцев. Плата и порядок, в том числе Kita-Gutschein, зависят от города и земли.
- DE: Ab dem ersten Geburtstag hat ein Kind Anspruch auf Betreuung in der Kita oder bei einer Tagespflege (§ 24 SGB VIII). Einen Platz in einer bestimmten Kita garantiert das nicht. Wo Sie den Antrag stellen, erfahren Sie beim Jugendamt oder bei der Stadt. Plätze sind oft knapp, melden Sie sich deshalb Monate vorher an. Kosten und Ablauf, auch der Kita-Gutschein, hängen von Stadt und Bundesland ab.
- UK: З першого дня народження дитина має право на місце в Kita або в Tagesmutter (§ 24 SGB VIII). Конкретний садок це право не гарантує. Куди подавати заяву, підкаже Jugendamt або місто. Місць часто бракує, тому записуйтеся заздалегідь, за кілька місяців. Оплата й порядок, зокрема Kita-Gutschein, залежать від міста й землі.

### children-doctor
Источники: «gesund.bund.de: обследования детей» https://gesund.bund.de/gesundheitsuntersuchungen-kinder-jugendliche ; «BMG: U- и J-обследования» https://www.bundesgesundheitsministerium.de/themen/praevention/kindergesundheit/frueherkennungsuntersuchung-bei-kindern
- RU: Для детей есть плановые осмотры U1–U9 и J1, государственная больничная касса их оплачивает. У каждого осмотра свой срок, записывайтесь к Kinderarzt заранее. Результаты вносят в жёлтую книжку (gelbes Heft), берите её с собой вместе с прививочным паспортом и карточкой кассы. Первые осмотры обычно проходят ещё в роддоме.
- DE: Für Kinder gibt es die Untersuchungen U1 bis U9 und J1. Die gesetzliche Krankenkasse bezahlt sie. Jede hat ihren Zeitraum, vereinbaren Sie den Termin beim Kinderarzt früh. Die Ergebnisse stehen im gelben Heft. Nehmen Sie es mit Impfpass und Versichertenkarte mit. Die ersten Untersuchungen finden meist in der Klinik statt.
- UK: Для дітей є планові огляди U1–U9 і J1, державна лікарняна каса їх оплачує. Кожен огляд має свій строк, записуйтеся до Kinderarzt заздалегідь. Результати вносять у жовту книжку (gelbes Heft), беріть її разом із паспортом щеплень і карткою каси. Перші огляди зазвичай проходять ще в пологовому.

### children-school
Источники: «Make it in Germany: школа» https://www.make-it-in-germany.com/de/leben-in-deutschland/mit-familie/schulsystem
- RU: Примерно с 6 лет дети в Германии обязаны ходить в школу. Государственные школы бесплатны. Дату, с которой начинается обязанность, и порядок записи устанавливает земля. После переезда обратитесь в Schulamt или в школу по месту жительства и спросите, какие документы нужны.
- DE: Ab etwa 6 Jahren müssen Kinder in Deutschland zur Schule gehen. Staatliche Schulen kosten nichts. Den Stichtag und die Anmeldung regelt jedes Bundesland selbst. Fragen Sie nach dem Umzug beim Schulamt oder bei der Schule in Ihrer Nähe, welche Unterlagen nötig sind.
- UK: Приблизно з 6 років діти в Німеччині зобов’язані ходити до школи. Державні школи безкоштовні. Дату, з якої починається обов’язок, і порядок запису визначає земля. Після переїзду зверніться до Schulamt або до школи за місцем проживання й запитайте, які документи потрібні.

### children-german
Источники: «Berlin: школьная интеграция» https://www.berlin.de/sen/bildung/schule/integration/ ; «Dresden: Schulpflicht» https://www.dresden.de/media/pdf/schulen/20190901_HZ-Schulpflicht_deut.pdf
- RU: Детям, которые ещё плохо говорят по-немецки, школы предлагают занятия Deutsch als Zweitsprache. В ряде земель новые ученики сначала учатся в отдельном классе: он называется Willkommensklasse, Vorbereitungsklasse или Deutschklasse. Потом ребёнок переходит в обычный класс. Спросите в школе или в Schulamt, что есть рядом с вами.
- DE: Für Kinder, die noch wenig Deutsch sprechen, bieten Schulen Deutsch als Zweitsprache an. In manchen Bundesländern lernen neue Kinder zuerst in einer eigenen Klasse, zum Beispiel Willkommensklasse, Vorbereitungsklasse oder Deutschklasse. Später wechseln sie in die Regelklasse. Fragen Sie in der Schule oder beim Schulamt, was es bei Ihnen gibt.
- UK: Дітям, які ще погано говорять німецькою, школи пропонують заняття Deutsch als Zweitsprache. У низці земель нові учні спершу вчаться в окремому класі: Willkommensklasse, Vorbereitungsklasse або Deutschklasse. Потім дитина переходить до звичайного класу. Запитайте в школі або в Schulamt, що є поруч із вами.

### children-students
Источники: «Deutsches Studierendenwerk: BAföG, 07/2026» https://www.studierendenwerke.de/fileadmin/user_upload/260710_DSW_Flyer_BAfoeG_web.pdf ; «Studierendenwerk Hamburg: BAföG и § 24» https://www.stwhh.de/fileadmin/user_upload/Internationales/__Downloads/Studierende_aus_dem_Ausland/Studierende_mit_Fluchthintergrund/BAfoeG_Studierende_Ukraine.pdf
- RU: BAföG помогает оплачивать жизнь во время учёбы. Заявление подают на bafoeg-digital.de, оно бесплатное. Задним числом деньги не платят, поэтому подавайте заранее. Люди с ВНЖ по § 24 тоже могут получить BAföG, если выполнены остальные условия. Условия поступления узнайте в приёмной комиссии вуза.
- DE: BAföG hilft, das Leben während der Ausbildung zu bezahlen. Den Antrag stellen Sie kostenlos auf bafoeg-digital.de. Rückwirkend wird nicht gezahlt, stellen Sie ihn deshalb früh. Auch mit einer Aufenthaltserlaubnis nach § 24 ist BAföG möglich, wenn die anderen Bedingungen erfüllt sind. Wie Sie zum Studium zugelassen werden, erfahren Sie bei der Hochschule.
- UK: BAföG допомагає оплачувати життя під час навчання. Заяву подають на bafoeg-digital.de, це безкоштовно. Заднім числом гроші не платять, тому подавайте заздалегідь. Люди з дозволом на проживання за § 24 теж можуть отримати BAföG, якщо виконані інші умови. Умови вступу дізнайтеся у приймальній комісії вишу.

### german-teacher
Источники: «Dresden: интеграционные курсы» https://www.dresden.de/de/leben/gesellschaft/migration/orientierungshilfen/sprache/Integrationskurse.php ; «VHS Berlin Tempelhof-Schöneberg: путь на курс» https://www.berlin.de/ba-tempelhof-schoeneberg/aktuelles/pressemitteilungen/2026/pressemitteilung.1650290.php
- RU: Начните с Volkshochschule в вашем городе: там консультируют и подбирают курс по уровню. На Integrationskurs нужна обязанность или разрешение. С 1 августа 2026 года заявления на допуск в BAMF снова принимают, но только в пределах свободных мест. Если вы получаете пособие, спросите о курсе в Jobcenter или Sozialamt.
- DE: Fragen Sie zuerst bei der Volkshochschule in Ihrer Stadt. Dort bekommen Sie Beratung und einen passenden Kurs. Für den Integrationskurs brauchen Sie eine Verpflichtung oder Zulassung. Seit dem 1. August 2026 nimmt das BAMF wieder Anträge an, aber nur für freie Plätze. Bekommen Sie Leistungen, fragen Sie beim Jobcenter oder Sozialamt.
- UK: Почніть із Volkshochschule у вашому місті: там консультують і добирають курс за рівнем. Для Integrationskurs потрібні зобов’язання або допуск. З 1 серпня 2026 року BAMF знову приймає заяви на допуск, але лише в межах вільних місць. Якщо ви отримуєте допомогу, запитайте про курс у Jobcenter або Sozialamt.

Перед записью открой каждый источник и сверь с ним текст. Если ссылка не открывается или текст расходится с источником, напиши об этом в отчёте и оставь `note`.

## Не делать

Не менять остальные карточки, тарифы и извлечение данных ИИ. PR не сливать.
