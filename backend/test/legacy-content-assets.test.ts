import assert from 'node:assert/strict';
import 'reflect-metadata';
import test from 'node:test';
import { LegacyContentAssetsController } from '../src/content/legacy-content-assets.controller';

test('legacy ContentFile avatar routes retain authentication and nested employee read permission', () => {
  const fileAvatar = LegacyContentAssetsController.prototype.avatarByFileId;
  const employeeAvatar = LegacyContentAssetsController.prototype.publicAvatarByEmployeeId;

  assert.equal(Reflect.getMetadata('public', fileAvatar), undefined);
  assert.equal(Reflect.getMetadata('public', employeeAvatar), undefined);
  assert.deepEqual(Reflect.getMetadata('permissions', fileAvatar), undefined);
  assert.deepEqual(Reflect.getMetadata('permissions', employeeAvatar), [
    'EmployeeProfileManagement.Get',
  ]);
});
