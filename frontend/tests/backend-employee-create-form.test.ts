import assert from 'node:assert/strict';
import test from 'node:test';
import { canSubmitEmployeeCreate, defaultEmployeeRoleNames, splitLegacyEmployeeFio, toggleEmployeeRole } from '../src/views/backend/model/employee-create-form';

test('employee FIO follows the legacy literal-space switch', () => {
  assert.deepEqual(splitLegacyEmployeeFio('Иванов'), { lastName: 'Иванов' });
  assert.deepEqual(splitLegacyEmployeeFio('Иванов Иван'), {
    lastName: 'Иванов',
    firstName: 'Иван',
  });
  assert.deepEqual(splitLegacyEmployeeFio('Иванов Иван Иванович'), {
    lastName: 'Иванов',
    firstName: 'Иван',
    middleName: 'Иванович',
  });
});

test('employee FIO retains empty tokens and leaves names unset outside one to three parts', () => {
  assert.deepEqual(splitLegacyEmployeeFio('Иванов  Иван'), {
    lastName: 'Иванов',
    firstName: '',
    middleName: 'Иван',
  });
  assert.deepEqual(splitLegacyEmployeeFio('Иванов Иван Иванович Петрович'), {});
});

test('employee create defaults to the legacy administrator role after roles load', () => {
  assert.deepEqual(defaultEmployeeRoleNames([{ name: 'Специалист' }, { name: 'Администратор' }]), ['Администратор']);
  assert.deepEqual(defaultEmployeeRoleNames([{ name: 'admin' }]), ['admin']);
  assert.deepEqual(defaultEmployeeRoleNames([{ name: 'Специалист' }]), []);
});

test('employee create preserves legacy multiple-role selection', () => {
  const withSecondRole = toggleEmployeeRole(['Администратор'], 'Специалист');
  assert.deepEqual(withSecondRole, ['Администратор', 'Специалист']);
  assert.deepEqual(toggleEmployeeRole(withSecondRole, 'Администратор'), ['Специалист']);
  assert.deepEqual(toggleEmployeeRole([], 'Специалист'), ['Специалист']);
});

test('employee creation remains available when the loaded role catalog is empty', () => {
  assert.equal(canSubmitEmployeeCreate(true, [], false), true);
  assert.equal(canSubmitEmployeeCreate(true, undefined, false), false);
  assert.equal(canSubmitEmployeeCreate(false, [], false), false);
  assert.equal(canSubmitEmployeeCreate(true, [], true), false);
});
