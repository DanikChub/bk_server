import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ReportsController } from '../src/reports/reports.controller';

test('legacy Excel endpoints require only the leaf grants on their C# methods', () => {
  assert.deepEqual(
    Reflect.getMetadata('permissions', ReportsController.prototype.tickets),
    ['Ticket.Get'],
  );
  assert.deepEqual(
    Reflect.getMetadata('permissions', ReportsController.prototype.contracts),
    ['Contract.Get'],
  );
});
