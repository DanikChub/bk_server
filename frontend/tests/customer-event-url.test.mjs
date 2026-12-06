import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadModel } from "./helpers/load-model.mjs";

const { customerEventTicketHref } = loadModel(
  fileURLToPath(
    new URL("../src/views/customers/model/event-ticket-url.ts", import.meta.url),
  ),
);

test("customer event links map the legacy ticket URL to the new details route", () => {
  assert.equal(customerEventTicketHref("/tickets/details/123456"), "/tickets/123456");
  assert.equal(customerEventTicketHref("/tickets/details/a b"), "/tickets/a%20b");
});

test("customer event links leave unrelated and missing URLs unchanged", () => {
  assert.equal(customerEventTicketHref("/tickets/123456"), "/tickets/123456");
  assert.equal(customerEventTicketHref(""), "");
  assert.equal(customerEventTicketHref(null), "");
});
