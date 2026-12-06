CREATE TABLE "backend"."user_presence" (
    "user_id" UUID NOT NULL,
    "tenant_id" UUID,
    "last_activity_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_presence_pkey" PRIMARY KEY ("user_id")
);

CREATE INDEX "user_presence_tenant_activity_idx"
    ON "backend"."user_presence"("tenant_id", "last_activity_at");

ALTER TABLE "backend"."user_presence"
    ADD CONSTRAINT "user_presence_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "public"."AbpUsers"("Id")
    ON DELETE CASCADE ON UPDATE NO ACTION;
