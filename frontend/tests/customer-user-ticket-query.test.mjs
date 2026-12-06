import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildCustomerUserTicketQuery, customerUserTicketPageButtons } from "../src/views/customers/model/customer-user-ticket-query.ts";

test("customer user ticket pages stay scoped to the linked identity and tenant, in Figma order", () => {
  const query = buildCustomerUserTicketQuery({
    identityUserId: "user-identity",
    tenantId: "customer-tenant",
    page: 2,
    search: "",
  });
  assert.equal(query.get("identityUserId"), "user-identity");
  assert.equal(query.get("tenantId"), "customer-tenant");
  assert.equal(query.get("skipCount"), "20");
  assert.equal(query.get("maxResultCount"), "10");
  assert.equal(query.get("sorting"), "creationTime desc");
  assert.equal(query.has("searchSubject"), false);
  assert.equal(query.has("searchTicketId"), false);
});

test("customer user ticket page size changes both the server limit and offset", () => {
  const query = buildCustomerUserTicketQuery({
    identityUserId: "user-identity",
    tenantId: "customer-tenant",
    page: 2,
    pageSize: 25,
    search: "",
  });
  assert.equal(query.get("skipCount"), "50");
  assert.equal(query.get("maxResultCount"), "25");
});

test("customer user ticket search targets subject text or an exact numeric ticket ID", () => {
  const bySubject = buildCustomerUserTicketQuery({
    identityUserId: "user-identity",
    tenantId: "customer-tenant",
    page: 0,
    search: "  договор  ",
  });
  assert.equal(bySubject.get("searchSubject"), "договор");
  assert.equal(bySubject.has("searchTicketId"), false);

  const byId = buildCustomerUserTicketQuery({
    identityUserId: "user-identity",
    tenantId: "customer-tenant",
    page: 0,
    search: " 128569 ",
  });
  assert.equal(byId.get("searchTicketId"), "128569");
  assert.equal(byId.has("searchSubject"), false);
});

test("customer user ticket pagination provides first, previous, numbered, next and last pages", () => {
  assert.deepEqual(customerUserTicketPageButtons(0, 15), [0, 1]);
  assert.deepEqual(customerUserTicketPageButtons(0, 0), []);
  assert.deepEqual(customerUserTicketPageButtons(0, 10), []);
  assert.deepEqual(customerUserTicketPageButtons(5, 55), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(customerUserTicketPageButtons(1, 85, 25), [0, 1, 2, 3]);
  assert.deepEqual(customerUserTicketPageButtons(3, 85), [0, "ellipsis", 2, 3, 4, "ellipsis", 8]);
  assert.deepEqual(customerUserTicketPageButtons(8, 85), [0, "ellipsis", 4, 5, 6, 7, 8]);
  const page = readFileSync(fileURLToPath(new URL("../src/views/customers/ui/customer-user-page.tsx", import.meta.url)), "utf8");
  assert.match(page, /ticketPageButtons\.length > 0/);
  assert.match(page, /Количество заявок на странице/);
  assert.match(page, /\[10, 25, 50, 100\]/);
  assert.match(page, /Событие/);
  assert.doesNotMatch(page, /canViewCustomerUsers[\s\S]{0,160}Событие/);
  assert.doesNotMatch(page, /<select value=\{10\} disabled>/);
  for (const label of ["Первая страница", "Предыдущая страница", "Следующая страница", "Последняя страница"]) {
    assert.ok(page.includes(label), `ticket pager should render ${label}`);
  }
});

test("customer user profile actions follow the Figma order and use local icon assets", () => {
  const page = readFileSync(fileURLToPath(new URL("../src/views/customers/ui/customer-user-page.tsx", import.meta.url)), "utf8");
  const start = page.indexOf('<nav className="customer-user-detail-actions"');
  const end = page.indexOf("</nav>", start);
  assert.ok(start >= 0 && end > start, "profile action navigation should exist");
  const actions = page.slice(start, end);
  const positions = [
    actions.indexOf("customer-user-action--create"),
    actions.indexOf("customer-user-action--event"),
    actions.indexOf("customer-user-action--block"),
    actions.indexOf("customer-user-action--edit"),
    actions.indexOf("customer-user-action--delete"),
    actions.indexOf("customer-user-action--rate"),
  ];
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  for (const asset of [
    "customer-user-create-ticket.svg",
    "customer-user-add-event.svg",
    "customer-user-block.svg",
    "customer-user-rate.svg",
  ]) assert.ok(actions.includes(asset), `profile action should use ${asset}`);
  assert.match(page, /profilePhoneNumbers\.map/);
});
