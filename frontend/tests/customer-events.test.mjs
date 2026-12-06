import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadModel } from "./helpers/load-model.mjs";

const {
  customerEventDayHeading,
  customerEventDayKey,
  customerEventTime,
  groupCustomerEvents,
} = loadModel(
  fileURLToPath(
    new URL("../src/views/customers/model/customer-events.ts", import.meta.url),
  ),
);

test("customer event feed groups newest-first by the Moscow calendar day", () => {
  const groups = groupCustomerEvents([
    { id: "yesterday", creationTime: "2026-10-21T07:12:00.000Z" },
    { id: "late-today", creationTime: "2026-10-22T08:30:00.000Z" },
    { id: "early-today", creationTime: "2026-10-22T06:03:00.000Z" },
  ]);

  assert.deepEqual(groups.map((group) => group.day), ["2026-10-22", "2026-10-21"]);
  assert.deepEqual(groups[0].events.map((event) => event.id), ["late-today", "early-today"]);
  assert.equal(customerEventDayKey("2026-10-21T21:30:00.000Z"), "2026-10-22");
  assert.equal(customerEventDayKey("not-a-date"), "");
});

test("customer event headings and times use Russian Moscow time", () => {
  const now = new Date("2026-10-22T09:00:00.000Z");
  assert.equal(customerEventDayHeading("2026-10-22", now), "Сегодня - четверг, 22 октября 2026");
  assert.equal(customerEventDayHeading("2026-10-21", now), "Вчера - среда, 21 октября 2026");
  assert.equal(customerEventDayHeading("2026-10-20", now), "Вторник, 20 октября 2026");
  assert.equal(customerEventTime("2026-10-22T07:03:00.000Z"), "10:03");
  assert.equal(customerEventTime("invalid"), "—");
});
