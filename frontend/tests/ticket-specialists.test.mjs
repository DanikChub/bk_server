import assert from "node:assert/strict";
import { test } from "node:test";
import { ticketSpecialistOptions } from "../src/views/backend/model/ticket-specialists.ts";

test("ticket specialist choices sort by last name and omit blank profiles", () => {
  const rows = [
    { Id: "3", LastName: "Яковлев", FirstName: "Зоя", MiddleName: "" },
    { Id: "1", LastName: "Иванов", FirstName: "Иван", MiddleName: "Иванович" },
    { Id: "2", LastName: "  ", FirstName: "", MiddleName: "\t" },
    { Id: "4", lastName: "Алексеев", firstName: "Анна", middleName: "" },
  ];

  assert.deepEqual(
    ticketSpecialistOptions(rows).map((row) => row.Id),
    ["4", "1", "3"],
  );
});
