CREATE TABLE IF NOT EXISTS backend.answer_template_metadata (
  id uuid PRIMARY KEY,
  is_active boolean NOT NULL DEFAULT true,
  creation_time timestamp(6) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO backend.answer_template_metadata (id, is_active, creation_time)
SELECT "Id", true, CURRENT_TIMESTAMP
FROM public."AnswerTemplates"
ON CONFLICT (id) DO NOTHING;
