import type { PortalSnapshot } from "./types";

export const portalFixture: PortalSnapshot = {
  profile: {
    id: "demo-client-graf", name: "Юлия Васильевна Граф", firstName: "Юлия", lastName: "Граф", middleName: "Васильевна", position: "ведущий специалист", phone: "+7 905 000 0000", email: "graf@yandex.ru", birthDate: "1981-09-18",
    organization: { name: "Администрация Букановского сельского поселения Кумылженского муниципального района Волгоградской области", address: "403424 Волгоградская область, Кумылженский район, станица Букановская, ул. Мира, д. 32", inn: "3424000200", kpp: "342401001", active: true },
    colleagues: ["Агеева Елена Прокофьевна", "Кошелева Елена Александровна", "Ильина Наталья Александровна", "Земцов Иван Яковлевич", "Луткова Анна Николаевна", "Цыганкова Жанна Валерьевна"].map((name, i) => ({ id: String(i + 1), name })),
  },
  tickets: [
    { id: "165593", subject: "Порядок предоставления ежегодного оплачиваемого отпуска", description: "Подскажите, как оформить ежегодный оплачиваемый отпуск сотруднику при изменении графика отпусков?", status: "В работе", section: "Трудовое законодательство", createdAt: "2026-10-30T14:45:00+03:00", packages: ["Сайт"], packageIds: ["demo-package-site"], specialist: "Макаровский Вадим", favorite: false, rating: null, attachments: [], messages: [{ id: "m1", author: "Макаровский Вадим", text: "Здравствуйте! Вопрос принят в работу. Уточните, пожалуйста, согласована ли новая дата отпуска с сотрудником?", createdAt: "2026-10-30T15:10:00+03:00", attachments: [] }] },
    { id: "165591", subject: "Изменение условий муниципального контракта", description: "Просим разъяснить порядок изменения существенных условий муниципального контракта.", status: "Требует уточнения", section: "Закупки (44-ФЗ, 223-ФЗ)", createdAt: "2026-10-29T11:25:00+03:00", packages: ["Стандарт"], packageIds: ["demo-package-standard"], specialist: "Екатерина Смирнова", favorite: true, rating: null, attachments: [], messages: [] },
    { id: "165565", subject: "Срок хранения первичных бухгалтерских документов", description: "Какой срок хранения установлен для первичных бухгалтерских документов?", status: "Закрыта", section: "Бухгалтерский учет", createdAt: "2026-10-27T10:00:00+03:00", specialist: "Анна Кузнецова", favorite: false, rating: null, attachments: [], messages: [{ id: "m2", author: "Анна Кузнецова", text: "Первичные учетные документы хранятся в течение сроков, установленных правилами архивного дела, но не менее пяти лет после отчетного года. Это демонстрационный пример ответа.", createdAt: "2026-10-28T12:00:00+03:00", attachments: [] }] },
    { id: "165564", subject: "Порядок учета муниципального имущества", description: "Просим подготовить консультацию по учету имущества.", status: "Новая", section: "Муниципальное имущество", createdAt: "2026-10-26T09:00:00+03:00", specialist: "Не назначен", favorite: false, rating: null, attachments: [], messages: [] },
  ],
  contracts: [
    { id: "c1", number: "655/23", statusTitle: "В ходе выполнения", package: "Сайт", startsAt: "2026-01-01", endsAt: "2026-12-31", progress: 52, active: true, months: [] },
    { id: "c2", number: "131/23", statusTitle: "В ходе выполнения", package: "Стандарт", startsAt: "2026-01-01", endsAt: "2026-12-31", progress: 52, active: true, months: ["сентябрь", "октябрь", "ноябрь", "декабрь"].map((month, i) => ({ month, limits: [{ title: "НПА", total: 30, used: i < 2 ? 6 + i * 4 : 0 }, { title: "Закупки", total: 10, used: i < 2 ? 5 - i * 2 : 0 }, { title: "Торги", total: 10, used: i < 2 ? 2 - i : 0 }] })) },
    { id: "c3", number: "115/22", statusTitle: "Завершен", package: "Стандарт", startsAt: "2025-01-01", endsAt: "2025-12-31", progress: 100, active: false, months: [] },
    { id: "c4", number: "103", statusTitle: "В ходе выполнения", package: "IT", startsAt: "2025-01-01", endsAt: "2025-12-31", progress: 100, active: false, months: [] },
  ],
  servicePackages: [
    { id: "demo-package-standard", name: "Стандарт", active: true },
    { id: "demo-package-site", name: "Сайт", active: true },
    { id: "demo-package-it", name: "IT", active: true },
    { id: "demo-package-base", name: "Базовый", active: false },
    { id: "demo-package-prof", name: "Проф", active: false },
    { id: "demo-package-premium", name: "Премиум", active: false },
    { id: "demo-package-claims", name: "Претензии", active: false },
    { id: "demo-package-accounting", name: "Бухучет", active: false },
    { id: "demo-package-other", name: "Иные услуги", active: false },
    { id: "demo-package-rgu", name: "РГУ", active: false },
    { id: "demo-package-its", name: "1С: ИТС", active: false },
  ],
  ticketTypes: [
    { id: "demo-written-type", name: "Письменная" },
    { id: "demo-consultation-type", name: "Консультация" },
  ],
  ticketSections: [
    { id: "demo-labor-section", name: "Трудовое законодательство" },
    { id: "demo-purchase-section", name: "Закупки (44-ФЗ, 223-ФЗ)" },
    { id: "demo-accounting-section", name: "Бухгалтерский учет" },
    { id: "demo-property-section", name: "Муниципальное имущество" },
  ],
  ticketContracts: [
    { id: "c1", number: "655/23", startsAt: "2026-01-01", endsAt: "2026-12-31" },
    { id: "c2", number: "131/23", startsAt: "2026-01-01", endsAt: "2026-12-31" },
  ],
  events: [
    { id: "e1", date: "2026-11-02", title: "Проверить ответ специалиста по заявке № 165593", completed: false, important: true },
    { id: "e2", date: "2026-11-02", title: "Подготовить уточнение по муниципальному контракту", completed: true, important: false },
    { id: "e3", date: "2026-11-10", title: "Проверить остатки лимитов по договору", completed: false, important: false },
    { id: "e4", date: "2026-11-25", title: "Обсудить продление договора с менеджером", completed: false, important: true },
  ],
  content: {
    news: [
      { id: "n1", title: "Внесение поправок в НК РФ в части страховых взносов и многое другое, или «Поменяем заново»", body: "В демонстрационном режиме показаны заголовки из макета. Полный текст новости будет поступать из сервиса материалов." },
      { id: "n2", title: "ФНС России утвердила новую форму акта сверки по налогам, сборам и страховым взносам", body: "Подробная информация появится после подключения сервиса новостей." },
      { id: "n3", title: "Шпаргалка для бухгалтера бюджетной сферы — изменения августа", body: "Материал библиотеки консультаций." },
      { id: "n4", title: "Правительство РФ актуализировало Положение о воинском учете", body: "Материал библиотеки консультаций." },
      { id: "n5", title: "«Не буди лихо, пока оно тихо…» Не нарушай закон в сфере воинского учета", body: "Материал библиотеки консультаций." },
    ],
    articles: [
      { id: "a1", title: "Вопрос: Какой срок хранения ТОРГ-12 и счетов-фактур? Правда ли, что на срок хранения влияет факт проведения налоговой проверки?", body: "Демонстрационный материал. Полный текст консультации будет загружаться из API.", icon: "a9517.png" },
      { id: "a2", title: "Информация Федеральной налоговой службы от 27 июля 2023 г. «ФНС России разъяснила, влияет ли истечение срока действия КЭП директора организации на подписанные им МЧД»", body: "Демонстрационный материал библиотеки консультаций.", icon: "6fc9d.png" },
      { id: "a3", title: "Вопрос: Кто и как выплачивает единовременное пособие при рождении ребенка: работодатель или СФР?", body: "Демонстрационный материал библиотеки консультаций.", icon: "a9517.png" },
      { id: "a4", title: "Ничего при ведении учета забывать нельзя…", body: "Демонстрационный материал библиотеки консультаций.", icon: "7952f.png" },
      { id: "a5", title: "Примерная форма Распоряжения «О возложении обязанностей директора муниципального учреждения»", body: "Демонстрационный материал библиотеки консультаций.", icon: "62246.png" },
      { id: "a6", title: "Что такое электронный СМАРТ-контроль (контроллинг) предприятия?", body: "Демонстрационный материал библиотеки консультаций.", icon: "e6cc9.png" },
    ],
  },
};
