import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadModel } from "./helpers/load-model.mjs";
const { demoPortalRepository: repository, validateQuestion } = loadModel(
  fileURLToPath(
    new URL(
      "../src/entities/client-portal/api/demo-repository.ts",
      import.meta.url,
    ),
  ),
);
const { initialTicketRatingDraft } = loadModel(
  fileURLToPath(
    new URL("../src/entities/client-portal/model/types.ts", import.meta.url),
  ),
);
const {
  portalTicketCounts,
  portalTicketBadgeCounts,
  portalGlobalNavigationCounts,
} = loadModel(
  fileURLToPath(
    new URL(
      "../src/entities/client-portal/model/ticket-counts.ts",
      import.meta.url,
    ),
  ),
);
const { orderPortalServicePackages } = loadModel(
  fileURLToPath(
    new URL(
      "../src/entities/client-portal/model/service-packages.ts",
      import.meta.url,
    ),
  ),
);
const {
  defaultPortalTicketSort,
  formatPortalTicketCreationDate,
  sortPortalTickets,
} = loadModel(
  fileURLToPath(
    new URL(
      "../src/entities/client-portal/model/ticket-sorting.ts",
      import.meta.url,
    ),
  ),
);
const { matchesTicketServicePackage } = loadModel(
  fileURLToPath(
    new URL(
      "../src/entities/client-portal/model/ticket-package-filter.ts",
      import.meta.url,
    ),
  ),
);
const { formatContractMonth, portalRenewalWarning, sortContractMonths, summarizeContractLimits } =
  loadModel(
    fileURLToPath(
      new URL(
        "../src/entities/client-portal/model/contracts.ts",
        import.meta.url,
      ),
    ),
  );
test("Profile renewal warning uses the last available contract and a seven-day window", () => {
  const contracts = [
    { id: "first", endsAt: "2026-12-11" },
    { id: "last", endsAt: "2026-12-16" },
  ];
  assert.equal(portalRenewalWarning(contracts, "2026-12-08"), undefined);
  assert.deepEqual(portalRenewalWarning(contracts, "2026-12-09"), { id: "last", days: 7 });
  assert.deepEqual(portalRenewalWarning(contracts, "2026-12-16"), { id: "last", days: 0 });
  assert.equal(portalRenewalWarning(contracts, "2026-12-17"), undefined);
  assert.equal(portalRenewalWarning([], "2026-12-09"), undefined);
});

const { formatPortalCalendarMonth, shiftPortalCalendarMonth } = loadModel(
  fileURLToPath(
    new URL("../src/views/client-portal/model/calendar.ts", import.meta.url),
  ),
);

test("Expired-contract dialog uses NEW Figma assets, geometry and content-area alignment", () => {
  const questionPage = readFileSync(
    fileURLToPath(
      new URL(
        "../src/views/client-portal/ui/question-page.tsx",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  const dialog = readFileSync(
    fileURLToPath(
      new URL(
        "../src/views/client-portal/ui/portal-dialog.tsx",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  const styles = readFileSync(
    fileURLToPath(
      new URL(
        "../src/views/client-portal/ui/client-portal.css",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  assert.match(
    questionPage,
    /headerIcon="\/design\/client\/65c47\.svg" closeIcon="\/design\/client\/91e78\.svg"/,
  );
  assert.match(
    dialog,
    /headerIcon && <Image className="portal-dialog-header-icon"/,
  );
  assert.match(
    styles,
    /\.portal-inactive-dialog\{width:min\(735px,calc\(100vw - 252px\)\);min-height:491px;transform:translateX\(110px\)\}/,
  );
  assert.match(styles, /\.portal-inactive-dialog>header\{height:50px/);
  assert.match(
    styles,
    /@media\(max-width:700px\)\{\.portal-inactive-dialog\{width:min\(735px,calc\(100vw - 32px\)\);min-height:0;transform:none\}/,
  );
});

test("Client calendar month navigation crosses year boundaries and formats the selected month for Figma", () => {
  assert.equal(shiftPortalCalendarMonth("2026-12", 1), "2027-01");
  assert.equal(shiftPortalCalendarMonth("2027-01", -1), "2026-12");
  assert.equal(formatPortalCalendarMonth("2023-08"), "Август 2023 г.");
});

test("Client calendar follows the Figma create flow and persists personal event completion", async () => {
  const created = await repository.createEvent({
    title: "Проверить срок подачи документов",
    description: "Проверить событие в кабинете клиента.",
    eventDate: "2026-09-24T00:00:00.000Z",
  });
  assert.equal(created.date, "2026-09-24");
  assert.equal(created.completed, false);
  const completed = await repository.setEventCompleted(created.id, true);
  assert.equal(completed.completed, true);

  const calendar = readFileSync(
    fileURLToPath(
      new URL(
        "../src/views/client-portal/ui/calendar-page.tsx",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  const repositorySource = readFileSync(
    fileURLToPath(
      new URL(
        "../src/entities/client-portal/api/http-repository.ts",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  assert.match(calendar, /Создать событие/);
  assert.match(calendar, /type="date"[\s\S]{0,100}aria-label="Дата календаря"/);
  assert.match(calendar, /repository\.createEvent/);
  assert.match(
    repositorySource,
    /async createEvent\(input: CreatePortalEvent\)/,
  );
  assert.match(repositorySource, /"portal\/events"/);
});

test("Client contract expansion shows localized months and used-over-limit totals in Figma order", () => {
  const months = [
    {
      month: "2026-09",
      limits: [
        { title: "НПА", total: 20, used: 1 },
        { title: "Закупки", total: 10, used: 0 },
      ],
    },
    {
      month: "2026-06",
      limits: [
        { title: "НПА", total: 20, used: 2 },
        { title: "Закупки", total: 10, used: 1 },
      ],
    },
  ];
  assert.deepEqual(
    sortContractMonths(months).map((month) => month.month),
    ["2026-06", "2026-09"],
  );
  assert.equal(formatContractMonth("2026-06"), "июнь 2026");
  assert.deepEqual(summarizeContractLimits(months), [
    { title: "НПА", total: 40, used: 3 },
    { title: "Закупки", total: 20, used: 1 },
  ]);
  assert.equal(formatContractMonth("2026-13"), "2026-13");
});

test("Client ticket navigation counts each Figma category across the full portal snapshot", () => {
  assert.deepEqual(
    portalTicketCounts([
      { status: "В работе", favorite: true },
      { status: "Требует уточнения" },
      { status: "Закрыта", favorite: true },
      { status: "Черновик" },
      { status: "Новая" },
    ]),
    {
      all: 4,
      new: 1,
      work: 1,
      clarification: 1,
      favorites: 2,
      drafts: 1,
      closed: 1,
    },
  );
});

test("Client ticket badges prefer the server projection of the legacy counters", () => {
  const tickets = [
    { status: "Новая", favorite: false },
    { status: "В работе", favorite: false },
  ];
  const badges = portalTicketBadgeCounts(tickets, {
    my: 9,
    favorites: 3,
    byStatus: { InProgress: 7, MoreDetails: 2, Draft: 4, Answered: 5 },
  });
  assert.deepEqual(badges, {
    all: 9,
    new: 1,
    work: 7,
    clarification: 2,
    favorites: 3,
    drafts: 4,
    closed: 5,
  });
});

test("Client global navigation badges show new/actionable tickets and calendar events", () => {
  assert.deepEqual(
    portalGlobalNavigationCounts(
      [
        { status: "Новая" },
        { status: "Требует уточнения" },
        { status: "В работе" },
      ],
      5,
      { my: 10, favorites: 0, byStatus: { New: 1, MoreDetails: 1 } },
    ),
    {
      tickets: 2,
      calendar: 5,
    },
  );
});

test("Client service packages keep active items first and use the Figma importance order", () => {
  const packages = orderPortalServicePackages([
    { id: "later-active", name: "Проф", active: true },
    { id: "later-inactive", name: "1С: ИТС", active: false },
    { id: "earlier-inactive", name: "Базовый", active: false },
    { id: "earlier-active", name: "Стандарт", active: true },
  ]);
  assert.deepEqual(
    packages.map((item) => item.id),
    ["earlier-active", "later-active", "earlier-inactive", "later-inactive"],
  );
});

test("Client ticket sorting defaults to legacy subject order and supports every Figma column", () => {
  const tickets = [
    {
      id: "10",
      subject: "Яблоко",
      status: "В работе",
      createdAt: "2026-02-01",
      packages: ["Сайт"],
    },
    {
      id: "2",
      subject: "Арбуз",
      status: "Новая",
      createdAt: "2026-01-01",
      packages: ["Стандарт"],
    },
  ];
  assert.equal(defaultPortalTicketSort, "subject-asc");
  assert.deepEqual(
    sortPortalTickets(tickets).map((ticket) => ticket.id),
    ["2", "10"],
  );
  assert.deepEqual(
    sortPortalTickets(tickets, "subject-desc").map((ticket) => ticket.id),
    ["10", "2"],
  );
  assert.deepEqual(
    sortPortalTickets(tickets, "status-asc").map((ticket) => ticket.id),
    ["10", "2"],
  );
  assert.deepEqual(
    sortPortalTickets(tickets, "status-desc").map((ticket) => ticket.id),
    ["2", "10"],
  );
  assert.deepEqual(
    sortPortalTickets(tickets, "package-asc").map((ticket) => ticket.id),
    ["10", "2"],
  );
  assert.deepEqual(
    sortPortalTickets(tickets, "id-asc").map((ticket) => ticket.id),
    ["2", "10"],
  );
  assert.deepEqual(
    sortPortalTickets(tickets, "createdAt-asc").map((ticket) => ticket.id),
    ["2", "10"],
  );
});

test("Client ticket list uses legacy date-only format and the exact Figma navigation assets", () => {
  assert.equal(
    formatPortalTicketCreationDate("2026-09-13T12:30:00Z"),
    "13.09.2026",
  );
  const shellPath = fileURLToPath(
    new URL("../src/widgets/client-shell/client-shell.tsx", import.meta.url),
  );
  const shell = readFileSync(shellPath, "utf8");
  for (const [asset, directory] of [
    ["457bc.svg", "new"],
    ["318c4.svg", "client"],
    ["d15da.svg", "client"],
    ["28c7d.svg", "new"],
    ["b5b13.svg", "client"],
    ["0de97.svg", "new"],
    ["845d1.svg", "new"],
  ]) {
    assert.ok(
      shell.includes(`"${asset}"`),
      `client navigation should use ${asset}`,
    );
    assert.ok(
      existsSync(
        new URL(`../public/design/${directory}/${asset}`, import.meta.url),
      ),
      `Figma asset ${asset} should exist`,
    );
  }
  const ticketPage = readFileSync(
    fileURLToPath(
      new URL(
        "../src/views/client-portal/ui/tickets-page.tsx",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  for (const asset of ["c5638.svg", "09e15.svg", "bcba8.svg"]) {
    assert.ok(
      ticketPage.includes(`file="${asset}"`),
      `ticket list should use ${asset}`,
    );
    assert.ok(
      existsSync(new URL(`../public/design/client/${asset}`, import.meta.url)),
      `Figma asset ${asset} should exist`,
    );
  }
  const portalCommon = readFileSync(
    fileURLToPath(
      new URL(
        "../src/views/client-portal/ui/portal-common.tsx",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  for (const asset of [
    "19a0f.svg",
    "558a6.svg",
    "cf927.svg",
    "fb934.svg",
    "25eb4.svg",
    "03ca3.svg",
  ]) {
    assert.ok(
      portalCommon.includes(asset),
      `ticket navigation should use ${asset}`,
    );
    assert.ok(
      existsSync(new URL(`../public/design/client/${asset}`, import.meta.url)),
      `Figma asset ${asset} should exist`,
    );
  }
});

test("the client ticket list defaults to the NEW Figma design", () => {
  const designPath = fileURLToPath(
    new URL("../src/shared/lib/client-design.tsx", import.meta.url),
  );
  const design = readFileSync(designPath, "utf8");
  assert.match(design, /"original" \| "adapted" \| "new"/);
  assert.match(design, /design === "adapted" \|\| design === "original" \? design : "new"/);

  const shellPath = fileURLToPath(
    new URL("../src/widgets/client-shell/client-shell.tsx", import.meta.url),
  );
  assert.match(readFileSync(shellPath, "utf8"), /value="new">NEW Figma/);

  const pagePath = fileURLToPath(
    new URL("../src/views/client-portal/ui/tickets-page.tsx", import.meta.url),
  );
  const page = readFileSync(pagePath, "utf8");
  assert.match(page, /portal-ticket-layout--new/);
  assert.match(page, /design === "new" && \(/);
  assert.match(page, /<PortalTitle>\{title\}<\/PortalTitle>/);
  assert.match(page, /aria-label="Навигационная цепочка"/);

  const stylePath = fileURLToPath(
    new URL("../src/views/client-portal/ui/client-portal.css", import.meta.url),
  );
  const styles = readFileSync(stylePath, "utf8");
  for (const selector of [
    ".portal-ticket-layout--new .portal-ticket-nav",
    ".portal-ticket-layout--new .portal-table",
    ".portal-ticket-layout--new .portal-badge",
    ".portal-ticket-layout--new .portal-package-badge",
  ]) {
    assert.ok(styles.includes(selector), `NEW ticket list should style ${selector}`);
  }
  assert.match(styles, /min-height:calc\(100vh - 145px\)/);
  assert.match(styles, /\.portal-ticket-layout--new\{min-height:0\}/);

  const registryPath = fileURLToPath(
    new URL("../src/shared/config/figma-screens.ts", import.meta.url),
  );
  const registry = readFileSync(registryPath, "utf8");
  assert.match(registry, /"id": "116:14586"[\s\S]*?"version": "new"/);
  assert.match(registry, /"href": "\/client\/tickets\?design=new"/);
});

test("Client ticket package filter uses the legacy ServicePackageId rather than the display name", () => {
  const ticket = {
    id: "1",
    packages: ["Одинаковое имя"],
    packageIds: ["package-id-1"],
  };
  assert.equal(matchesTicketServicePackage(ticket, ""), true);
  assert.equal(matchesTicketServicePackage(ticket, "package-id-1"), true);
  assert.equal(matchesTicketServicePackage(ticket, "Одинаковое имя"), false);
  assert.equal(matchesTicketServicePackage(ticket, "package-id-2"), false);
});

test("A draft can be reopened and submitted using the same identity without duplicate tickets", async () => {
  const input = {
    subject: "  Проверка черновика  ",
    description: "",
    ticketTypeId: "demo-written-type",
    ticketSectionId: null,
    contractId: "c1",
    draft: true,
    files: [],
    existingAttachments: [],
  };
  const draft = await repository.saveQuestion(input);
  assert.equal(draft.status, "Черновик");
  await assert.rejects(
    repository.saveQuestion({ ...input, id: draft.id, draft: false }),
    /Опишите/,
  );
  const submitted = await repository.saveQuestion({
    ...input,
    id: draft.id,
    description: "Уточнение вопроса",
    draft: false,
  });
  assert.equal(submitted.id, draft.id);
  assert.equal(submitted.status, "Новая");
  assert.equal(submitted.ticketTypeId, input.ticketTypeId);
  assert.equal(submitted.ticketSectionId, null);
  assert.equal(submitted.contractId, input.contractId);
  assert.equal(
    (await repository.load()).tickets.filter((t) => t.id === draft.id).length,
    1,
  );
  await assert.rejects(
    repository.saveQuestion({ ...input, id: draft.id }),
    /только собственный черновик/,
  );
});

test("File limits account for both retained and newly selected attachments", () => {
  const base = {
    subject: "Вопрос",
    description: "Текст",
    ticketTypeId: "demo-written-type",
    contractId: "c1",
    draft: false,
    files: [],
    existingAttachments: [],
  };
  assert.throws(() => validateQuestion({ ...base, subject: " " }), /тему/);
  assert.throws(
    () => validateQuestion({ ...base, subject: "x".repeat(251) }),
    /250/,
  );
  const file = { size: 30 * 1024 * 1024 };
  assert.throws(
    () =>
      validateQuestion({ ...base, files: [file], existingAttachments: [file] }),
    /50 МБ/,
  );
  assert.doesNotThrow(() =>
    validateQuestion({ ...base, files: [{ size: 50 * 1024 * 1024 }] }),
  );
});

test("Closed tickets cannot accept replies; any ticket can be rated in half-star steps from zero to five", async () => {
  assert.equal(initialTicketRatingDraft(null), 1);
  assert.equal(initialTicketRatingDraft(4.5), 4.5);
  const ticketPage = readFileSync(
    fileURLToPath(
      new URL("../src/views/client-portal/ui/ticket-page.tsx", import.meta.url),
    ),
    "utf8",
  );
  assert.match(ticketPage, /disabled=\{busy\}/);
  assert.doesNotMatch(
    ticketPage,
    /disabled=\{ticket\.status\s*!==\s*["']Закрыта["']/,
  );
  await assert.rejects(repository.reply("165565", "Ответ", []), /недоступна/);
  const inProgressRated = await repository.rate("165593", 5);
  assert.equal(inProgressRated.rating, 5);
  await assert.rejects(repository.rate("165565", 6), /от 0 до 5 с шагом 0,5/);
  await assert.rejects(
    repository.rate("165565", 4.25),
    /от 0 до 5 с шагом 0,5/,
  );
  const rated = await repository.rate("165565", 4.5);
  assert.equal(rated.rating, 4.5);
  const updated = await repository.reply(
    "165591",
    "Согласовано с сотрудником",
    [],
  );
  assert.equal(updated.status, "В работе");
  assert.equal(updated.messages.at(-1).text, "Согласовано с сотрудником");
});

test("Unavailable records fail instead of modifying another record; returned snapshots are detached", async () => {
  await assert.rejects(repository.setFavorite("missing", true), /не найдена/);
  await assert.rejects(
    repository.requestRenewal("missing", "Продлить", []),
    /не найден/,
  );
  const first = await repository.load();
  first.profile.name = "Changed";
  assert.notEqual((await repository.load()).profile.name, "Changed");
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(repository.load(controller.signal), {
    name: "AbortError",
  });
});

test("Renewal requests stay in the demo and retain the selected contract number", async () => {
  const before = await repository.load();
  await repository.requestRenewal("c2", "Прошу продлить договор.", []);
  const after = await repository.load();
  assert.equal(after.tickets.length, before.tickets.length + 1);
  assert.equal(after.tickets[0].subject, "Продление договора № 131/23");
});

test("Client profile editing saves first, middle and last names with its contact fields", async () => {
  const before = (await repository.load()).profile;
  const after = await repository.updateProfile({
    firstName: "Ирина",
    lastName: "Тестова",
    middleName: "Петровна",
    position: before.position,
    phone: before.phone,
    email: before.email,
    birthDate: before.birthDate,
  });
  assert.equal(after.firstName, "Ирина");
  assert.equal(after.lastName, "Тестова");
  assert.equal(after.middleName, "Петровна");
  assert.equal(after.name, "Тестова Ирина Петровна");
  await repository.updateProfile({
    firstName: before.firstName,
    lastName: before.lastName,
    middleName: before.middleName,
    position: before.position,
    phone: before.phone,
    email: before.email,
    birthDate: before.birthDate,
  });
});

test("Client profile matches the NEW Figma card geometry and responsive stack", () => {
  const profilePage = readFileSync(
    fileURLToPath(
      new URL("../src/views/client-portal/ui/profile-page.tsx", import.meta.url),
    ),
    "utf8",
  );
  const styles = readFileSync(
    fileURLToPath(
      new URL("../src/views/client-portal/ui/client-portal.css", import.meta.url),
    ),
    "utf8",
  );

  assert.ok(profilePage.includes("<h2>Личные данные</h2>"));
  assert.ok(profilePage.includes('className="table-scroll portal-profile-contract-scroll"'));
  assert.ok(profilePage.includes('tabIndex={0}'));
  assert.ok(profilePage.includes('file="db998.svg"'));
  assert.ok(
    existsSync(new URL("../public/design/client/db998.svg", import.meta.url)),
  );
  assert.ok(
    profilePage.includes('src={profile.avatarUrl ?? "/design/client/33eed.png"}'),
  );
  assert.ok(
    existsSync(new URL("../public/design/client/33eed.png", import.meta.url)),
  );
  assert.ok(
    profilePage.indexOf("<dt>ИНН / КПП:</dt>") <
      profilePage.indexOf("<dt>Адрес:</dt>"),
  );
  assert.match(
    styles,
    /\.portal-profile-info\{grid-template-columns:600fr 1027fr;gap:20px;margin:43px 13px 0 0\}/,
  );
  assert.match(
    styles,
    /@media\(max-width:1000px\)\{\.portal-profile-info\{grid-template-columns:minmax\(0,1fr\);gap:16px;margin:16px 0 0\}\.portal-profile-info>section\{min-height:0\}/,
  );
  assert.match(
    styles,
    /\.portal-profile-contract-scroll\{position:relative;max-height:419px;overflow:auto;scrollbar-color:#dde4e8 #f3f3f4/,
  );
});
