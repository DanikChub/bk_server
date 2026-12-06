import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadModel } from "./helpers/load-model.mjs";

const { legacyFirstHundredReportHref, reportHref } = loadModel(
  fileURLToPath(
    new URL("../src/shared/lib/report-export.ts", import.meta.url),
  ),
);

test("contract report link keeps the active manager and contract filters", () => {
  const source = new URLSearchParams({
    searchName: "Поставка",
    searchStatusId: "status-1",
    managerId: "manager-1",
    skipCount: "20",
    maxResultCount: "20",
  });
  const url = new URL(
    reportHref("/api/v1/reports/contracts", source),
    "https://example.test",
  );

  assert.equal(url.searchParams.get("searchName"), "Поставка");
  assert.equal(url.searchParams.get("searchStatusId"), "status-1");
  assert.equal(url.searchParams.get("managerId"), "manager-1");
});

test("legacy ticket and user exports keep filters and request the first 100 rows", () => {
  const source = new URLSearchParams({
    searchStr: "Иванов",
    searchByActive: "active",
    searchResponsibleManagerId: "manager-1",
    skip: "30",
    take: "30",
  });
  const url = new URL(
    legacyFirstHundredReportHref("/api/v1/reports/users", source),
    "https://example.test",
  );

  assert.equal(url.searchParams.get("searchStr"), "Иванов");
  assert.equal(url.searchParams.get("searchByActive"), "active");
  assert.equal(url.searchParams.get("searchResponsibleManagerId"), "manager-1");
  assert.equal(url.searchParams.get("skipCount"), "0");
  assert.equal(url.searchParams.get("maxResultCount"), "100");
  assert.equal(url.searchParams.has("skip"), false);
  assert.equal(url.searchParams.has("take"), false);
});

test("legacy ticket exports retain status and favorites filters", () => {
  const source = new URLSearchParams({
    search: "договора",
    status: "InProgress",
    favoritesOnly: "true",
    skip: "60",
    take: "30",
  });
  const url = new URL(
    legacyFirstHundredReportHref("/api/v1/reports/tickets", source),
    "https://example.test",
  );

  assert.equal(url.searchParams.get("search"), "договора");
  assert.equal(url.searchParams.get("status"), "InProgress");
  assert.equal(url.searchParams.get("favoritesOnly"), "true");
  assert.equal(url.searchParams.get("skipCount"), "0");
  assert.equal(url.searchParams.get("maxResultCount"), "100");
});
