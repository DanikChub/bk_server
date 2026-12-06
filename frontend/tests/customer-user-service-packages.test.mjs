import assert from "node:assert/strict";
import { test } from "node:test";
import { customerUserServicePackages } from "../src/views/customers/model/customer-user-service-packages.ts";

test("customer-user profile hides packages unless the legacy active contract exists", () => {
  assert.deepEqual(
    customerUserServicePackages(
      '[{"name":"Поддержка","style":"#2f8"}]',
      false,
    ),
    [],
  );
});

test("customer-user profile shows distinct package badges when a contract is active", () => {
  assert.deepEqual(
    customerUserServicePackages(
      '[{"name":"Поддержка","style":"#2f8"},{"Name":"Поддержка","Style":"#f00"},{"name":"Консультации"}]',
      true,
    ),
    [
      { name: "Поддержка", style: "#2f8" },
      { name: "Консультации", style: "" },
    ],
  );
});

test("customer-user package projection tolerates invalid stored JSON", () => {
  assert.deepEqual(customerUserServicePackages("{invalid", true), []);
});
