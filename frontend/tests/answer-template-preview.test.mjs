import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadModel } from "./helpers/load-model.mjs";

const { answerTemplatePreview } = loadModel(
  fileURLToPath(
    new URL(
      "../src/views/backend/model/answer-template-preview.ts",
      import.meta.url,
    ),
  ),
);

test("answer template table preview extracts readable text from rich HTML", () => {
  assert.equal(
    answerTemplatePreview(
      "<p><strong>Добрый день</strong>, пример&nbsp;текста</p><ul><li>Первый</li><li>Второй</li></ul>",
    ),
    "Добрый день, пример текста Первый Второй",
  );
});

test("answer template preview decodes entities and omits comments and executable blocks", () => {
  assert.equal(
    answerTemplatePreview(
      "<!-- note --><style>.x{display:none}</style><p>A &amp; B &lt; C &#x1F680;</p><script>drop()</script>",
    ),
    "A & B < C 🚀",
  );
});
