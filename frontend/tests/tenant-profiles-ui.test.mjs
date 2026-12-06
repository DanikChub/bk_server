import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const source = readFileSync(
  fileURLToPath(
    new URL(
      "../src/views/backend/ui/live-tenant-profiles.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);

test("tenant profile table and delete confirmation match the legacy page", () => {
  const headers = [...source.matchAll(/<th>(.*?)<\/th>/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(headers, [
    "Действия",
    "Краткое наименование",
    "Полное наименование",
    "Адрес",
  ]);
  assert.match(
    source,
    /Вы действительно хотите удалить \$\{profile\.shortName\}\?/,
  );
  assert.match(source, /sorting=ShortName%20asc/);
  assert.match(source, /Новый тенант/);
  assert.doesNotMatch(source, /canCreate/);
});

test("tenant administrator create form respects the legacy 128 character password limit", () => {
  assert.match(
    source,
    /type="password"[\s\S]*?minLength=\{1\}[\s\S]*?maxLength=\{128\}/,
  );
});
