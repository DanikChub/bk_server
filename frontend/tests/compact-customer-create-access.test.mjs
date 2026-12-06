import assert from "node:assert/strict";
import { test } from "node:test";
import { canOpenCompactCustomerCreate } from "../src/views/customers/model/compact-customer-create-access.ts";

test("compact customer creation requires both legacy create permissions", () => {
  assert.equal(canOpenCompactCustomerCreate(null), false);
  assert.equal(canOpenCompactCustomerCreate(undefined), false);
  assert.equal(canOpenCompactCustomerCreate([]), false);
  assert.equal(
    canOpenCompactCustomerCreate(["CustomerManagement.Create"]),
    false,
  );
  assert.equal(
    canOpenCompactCustomerCreate(["EmployeeManagement.Create"]),
    false,
  );
  assert.equal(
    canOpenCompactCustomerCreate([
      "CustomerManagement.Create",
      "EmployeeManagement.Create",
    ]),
    true,
  );
  assert.equal(
    canOpenCompactCustomerCreate([
      "CustomerManagement.Create",
      "EmployeeManagement.Create",
      "Ticket.Get",
    ]),
    true,
  );
});
