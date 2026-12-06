import assert from "node:assert/strict";
import { test } from "node:test";
import { contractActionPermissions } from "../src/views/backend/model/contract-action-permissions.ts";

test("contract detail actions follow their legacy permission gates", () => {
  assert.deepEqual(contractActionPermissions([]), {
    canEdit: false,
    canCreatePackage: false,
    canDelete: false,
    canEditTags: false,
    canDeleteTags: false,
  });
  assert.deepEqual(
    contractActionPermissions(["Contract", "Contract.Get"]),
    {
      canEdit: false,
      canCreatePackage: false,
      canDelete: false,
      canEditTags: false,
      canDeleteTags: true,
    },
  );
  assert.deepEqual(contractActionPermissions(["Contract.Create"]), {
    canEdit: false,
    canCreatePackage: true,
    canDelete: false,
    canEditTags: false,
    canDeleteTags: false,
  });
  assert.deepEqual(
    contractActionPermissions(["Contract", "Contract.Edit", "Contract.Delete"]),
    {
      canEdit: true,
      canCreatePackage: false,
      canDelete: true,
      canEditTags: true,
      canDeleteTags: true,
    },
  );
});
