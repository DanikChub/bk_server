CREATE SCHEMA IF NOT EXISTS backend;

CREATE TABLE backend."CustomerUserRatings" (
  "Id" UUID NOT NULL,
  "CustomerUserProfileId" UUID NOT NULL,
  "RaterUserId" UUID NOT NULL,
  "Rating" SMALLINT NOT NULL,
  "Comment" VARCHAR(2000) NOT NULL DEFAULT '',
  "CreationTime" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "LastModificationTime" TIMESTAMP(6),
  CONSTRAINT "PK_CustomerUserRatings" PRIMARY KEY ("Id"),
  CONSTRAINT "CK_CustomerUserRatings_Rating" CHECK ("Rating" BETWEEN 1 AND 5),
  CONSTRAINT "FK_CustomerUserRatings_CustomerUserProfiles_ProfileId"
    FOREIGN KEY ("CustomerUserProfileId") REFERENCES public."CustomerUserProfiles"("Id")
    ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT "FK_CustomerUserRatings_AbpUsers_RaterId"
    FOREIGN KEY ("RaterUserId") REFERENCES public."AbpUsers"("Id")
    ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "IX_CustomerUserRatings_ProfileId_RaterId"
  ON backend."CustomerUserRatings"("CustomerUserProfileId", "RaterUserId");
CREATE INDEX "IX_CustomerUserRatings_ProfileId_CreationTime"
  ON backend."CustomerUserRatings"("CustomerUserProfileId", "CreationTime");
