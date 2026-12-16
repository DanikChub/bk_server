ALTER TABLE public."Contracts" ADD COLUMN "PayerOrganizationId" uuid;

ALTER TABLE public."Contracts"
  ADD CONSTRAINT "FK_Contracts_TenantProfiles_PayerOrganizationId"
  FOREIGN KEY ("PayerOrganizationId") REFERENCES public."TenantProfiles"("Id")
  ON DELETE SET NULL ON UPDATE NO ACTION;

CREATE INDEX "IX_Contracts_PayerOrganizationId"
  ON public."Contracts" ("PayerOrganizationId");
