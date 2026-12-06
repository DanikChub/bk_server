import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateCustomerPassword } from '../src/views/customers/model/customer-password';
import { customerUserCreatePayload } from '../src/views/customers/model/customer-user-create';
import { splitLegacyCustomerName } from '../src/views/customers/model/customer-user-form';

test('customer user name parsing matches the legacy literal-space split', () => {
  assert.deepEqual(splitLegacyCustomerName('Иванов Иван'), {
    lastName: 'Иванов',
    firstName: 'Иван',
    middleName: '',
  });
  assert.deepEqual(splitLegacyCustomerName('Иванов Иван Петрович'), {
    lastName: 'Иванов',
    firstName: 'Иван',
    middleName: 'Петрович',
  });
  assert.deepEqual(splitLegacyCustomerName('Иванов'), {
    lastName: 'Иванов',
    firstName: '',
    middleName: '',
  });
  assert.deepEqual(splitLegacyCustomerName('Иванов  Иван Петрович'), {
    lastName: 'Иванов',
    firstName: '',
    middleName: 'Иван Петрович',
  });
});

test('generated customer password follows legacy length and character classes', () => {
  const password = generateCustomerPassword();
  assert.equal(password.length, 12);
  assert.match(password, /[a-z]/);
  assert.match(password, /[A-Z]/);
  assert.match(password, /[0-9]/);
  assert.match(password, /[!@#$%^&*]/);
});

test('customer user create payload matches the legacy CreateUser page and Nest endpoint', () => {
  assert.deepEqual(
    customerUserCreatePayload({
      login: 'client.user',
      password: 'TempPass!9',
      email: 'user@example.test',
      firstName: 'Иван',
      lastName: 'Иванов',
      middleName: 'Иванович',
      phoneNumber: '+79991234567',
      phoneNumbers: ['+79991234567'],
      jobPost: 'Менеджер',
      dateOfBirthDay: '1990-02-03',
    }),
    {
      login: 'client.user',
      password: 'TempPass!9',
      email: 'user@example.test',
      firstName: 'Иван',
      lastName: 'Иванов',
      middleName: 'Иванович',
      phoneNumber: '+79991234567',
      phoneNumbers: ['+79991234567'],
      jobPost: 'Менеджер',
      dateOfBirthDay: '1990-02-03',
    },
  );
  assert.equal(
    customerUserCreatePayload({
      login: 'client.no-birthday',
      password: 'TempPass!9',
      email: 'no-birthday@example.test',
      firstName: 'Без',
      lastName: 'Даты',
      middleName: '',
      phoneNumber: '',
      jobPost: 'Менеджер',
      dateOfBirthDay: '',
    }).phoneNumber,
    null,
  );
  assert.deepEqual(
    customerUserCreatePayload({
      login: 'client.multiple-phones',
      password: 'TempPass!9',
      email: 'multiple@example.test',
      firstName: 'Несколько',
      lastName: 'Номеров',
      middleName: '',
      phoneNumber: '+79991234567',
      phoneNumbers: ['+79991234567', '+78005553535'],
      jobPost: 'Менеджер',
      dateOfBirthDay: '',
    }).phoneNumbers,
    ['+79991234567', '+78005553535'],
  );
  assert.equal(
    customerUserCreatePayload({
      login: 'client.no-birthday',
      password: 'TempPass!9',
      email: 'no-birthday@example.test',
      firstName: 'Без',
      lastName: 'Даты',
      middleName: '',
      phoneNumber: '',
      jobPost: 'Менеджер',
      dateOfBirthDay: '',
    }).dateOfBirthDay,
    null,
  );
});
