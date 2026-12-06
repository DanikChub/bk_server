import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { customerUserCreatePayload } from "../src/views/customers/model/customer-user-create.ts";

const page = readFileSync(
  fileURLToPath(new URL("../src/views/customers/ui/customer-user-page.tsx", import.meta.url)),
  "utf8",
);

test("customer user creation follows Figma fields and legacy optionality", () => {
  assert.match(page, /splitLegacyCustomerName\(String\(form\.get\("fio"\)/);
  assert.match(page, /`customers\/\$\{customerId\}\/users`/);
  assert.match(page, /EmployeeManagement\.Create/);
  assert.doesNotMatch(page, /nestBackend<\{ id: string \}>\([\s\S]{0,80}"users"/);
  assert.match(page, /field\("ФИО", "fio"[\s\S]{0,180}Введите ФИО пользователя/);
  assert.match(page, /placeholder: "Введите должность пользователя"/);
  assert.match(page, /placeholder: "Введите e-mail пользователя"/);
  assert.match(page, /placeholder: "Введите логин"/);
  assert.match(page, /minLength=\{10\}/);
  assert.match(page, /name="phoneNumbers"/);
  assert.match(page, /aria-label="Добавить телефон"/);
  assert.match(page, /aria-label=\{`Удалить телефон/);
  assert.doesNotMatch(page, /field\("Телефон", "phoneNumber"[\s\S]{0,120}required:/);
  assert.doesNotMatch(page, /"dateOfBirthDay",[\s\S]{0,180}required:/);
  const createFields = page.slice(page.indexOf('field("ФИО", "fio"'));
  assert.ok(createFields.indexOf('field("ФИО", "fio"') < createFields.indexOf('field("Должность",'));
  assert.ok(createFields.indexOf('field("Должность",') < createFields.indexOf('<label className="customer-user-phones-field">'));
  assert.ok(createFields.indexOf('<label className="customer-user-phones-field">') < createFields.indexOf('field("E-mail",'));
  assert.ok(createFields.indexOf('field("E-mail",') < createFields.indexOf('"Дата рождения"'));
  assert.ok(createFields.indexOf('"Дата рождения"') < createFields.indexOf('field("Логин",'));
  assert.ok(createFields.indexOf('field("Логин",') < createFields.indexOf("Временный пароль"));
  assert.match(page, /\{userId && \([\s\S]{0,100}\{field\("Страна"/);

  const dto = readFileSync(
    fileURLToPath(new URL("../../backend/src/customers/customers.dto.ts", import.meta.url)),
    "utf8",
  );
  assert.match(dto, /export class CustomerUserCreateDto\s*\{[\s\S]*?@MinLength\(10\)\s+password!: string;/);
  assert.match(dto, /@IsOptional\(\)\s+@IsDateString\(\{ strict: true \}\)\s+dateOfBirthDay\?: string \| null/);
  assert.deepEqual(
    customerUserCreatePayload({
      login: "new.client",
      password: "TempPass!9",
      email: "client@example.test",
      firstName: "Иван",
      lastName: "Иванов",
      middleName: "Иванович",
      phoneNumber: "",
      phoneNumbers: [],
      jobPost: "Специалист",
      dateOfBirthDay: "",
    }),
    {
      login: "new.client",
      password: "TempPass!9",
      email: "client@example.test",
      firstName: "Иван",
      lastName: "Иванов",
      middleName: "Иванович",
      phoneNumber: null,
      phoneNumbers: [],
      jobPost: "Специалист",
      dateOfBirthDay: null,
    },
  );
});
