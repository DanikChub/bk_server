import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadModel } from "./helpers/load-model.mjs";

const { ticketFilesZipHref, ticketHistoryFilesZipHref } = loadModel(
  fileURLToPath(new URL("../src/shared/lib/ticket-files.ts", import.meta.url)),
);

test("ticket bulk download points to the authenticated all-attachments archive", () => {
  assert.equal(
    ticketFilesZipHref("123456"),
    "/api/nest/tickets/123456/files/zip",
  );
});

test("history bulk download encodes the ticket and history identifiers", () => {
  assert.equal(
    ticketHistoryFilesZipHref("123456", "history id/1"),
    "/api/nest/tickets/123456/files/zip?scope=history&historyId=history%20id%2F1",
  );
});
