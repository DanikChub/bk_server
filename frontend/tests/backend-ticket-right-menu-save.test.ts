import assert from "node:assert/strict";
import { test } from "node:test";
import { saveTicketRightMenu } from "../src/views/backend/ui/ticket-right-menu-save";

const submission = {
  eventTitle: "Созвон с клиентом",
  eventDate: "2026-12-03T10:30:00.000Z",
  tenantId: "tenant-id",
  statusId: "status-id",
  sectionId: "section-id",
  specialistId: "specialist-id",
  typeId: "type-id",
  constraintTypeId: "constraint-id",
  constraintValue: 4,
};

test("right ticket panel saves each action sequentially in legacy order", async () => {
  const calls: Array<[string, string, unknown]> = [];
  let eventCreated = false;
  await saveTicketRightMenu(
    "42",
    submission,
    async (path, method, body) => {
      calls.push([path, method, body]);
    },
    () => {
      eventCreated = true;
    },
  );

  assert.deepEqual(
    calls.map(([path]) => path),
    [
      "events",
      "tickets/42/status",
      "tickets/42/section",
      "tickets/42/assign",
      "tickets/42/type",
      "tickets/42/constraint",
    ],
  );
  assert.deepEqual(calls[0], [
    "events",
    "POST",
    {
      title: submission.eventTitle,
      description: submission.eventTitle,
      type: 0,
      date: submission.eventDate,
      ticketId: "42",
      tenantId: "tenant-id",
    },
  ]);
  assert.deepEqual(calls[5]?.[2], {
    constraintTypeId: "constraint-id",
    value: 4,
  });
  assert.equal(eventCreated, true);
});

test("right ticket panel stops on the first failure and keeps earlier commits", async () => {
  const calls: string[] = [];
  const expectedError = new Error("assign failed");
  await assert.rejects(
    saveTicketRightMenu(
      "42",
      { ...submission, eventTitle: "" },
      async (path) => {
        calls.push(path);
        if (path.endsWith("/assign")) throw expectedError;
      },
    ),
    expectedError,
  );
  assert.deepEqual(calls, [
    "tickets/42/status",
    "tickets/42/section",
    "tickets/42/assign",
  ]);
});

test("right ticket panel only sends actions granted to the current user", async () => {
  const calls: string[] = [];
  await saveTicketRightMenu(
    "42",
    submission,
    async (path) => {
      calls.push(path);
    },
    undefined,
    { createEvent: false, editTicket: true, assignSpecialist: false },
  );
  assert.deepEqual(calls, [
    "tickets/42/status",
    "tickets/42/section",
    "tickets/42/type",
    "tickets/42/constraint",
  ]);
});

test("right ticket panel can save an event without ticket edit or specialist assignment grants", async () => {
  const calls: string[] = [];
  await saveTicketRightMenu(
    "42",
    submission,
    async (path) => {
      calls.push(path);
    },
    undefined,
    { createEvent: true, editTicket: false, assignSpecialist: false },
  );
  assert.deepEqual(calls, ["events"]);
});
