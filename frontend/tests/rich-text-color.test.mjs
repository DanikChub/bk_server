import assert from "node:assert/strict";
import test from "node:test";
import {
  inlineRichTextColor,
  normalizeRichTextColor,
} from "../src/views/backend/model/rich-text-color.ts";

test("answer editor preserves safe legacy inline color declarations only", () => {
  assert.equal(
    inlineRichTextColor(
      "font-size: 40px; color: rgb(26, 179, 148); background: url(javascript:alert(1))",
    ),
    "color: rgb(26, 179, 148)",
  );
  assert.equal(
    inlineRichTextColor("color: #1ab394; font-weight: bold"),
    "color: #1ab394",
  );
  assert.equal(
    inlineRichTextColor("background-image: url(https://example.test/x)"),
    null,
  );
  assert.equal(inlineRichTextColor("color: url(javascript:alert(1))"), null);
  assert.equal(normalizeRichTextColor("red"), "red");
  assert.equal(normalizeRichTextColor("var(--unsafe)"), null);
});
