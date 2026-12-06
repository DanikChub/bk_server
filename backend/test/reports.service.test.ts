import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { test } from 'node:test';
import { ReportsService } from '../src/reports/reports.service';

test('user Excel report preserves legacy filters, first-100 page and workbook layout', async () => {
  let listInput: Record<string, unknown> | undefined;
  const users = {
    list: async (input: Record<string, unknown>) => {
      listInput = input;
      return {
        totalCount: 101,
        items: [
          {
            fullName: 'Иванов Иван Иванович',
            jobPost: 'Юрист',
            direction: null,
            tenantShortName: 'Клиент',
            actualizationTime: new Date('2026-06-02T00:00:00.000Z'),
          },
          {
            fullName: 'Петров Петр Петрович',
            jobPost: 'Бухгалтер',
            direction: null,
            tenantShortName: 'Организация',
            actualizationTime: new Date('0001-01-01T00:00:00.000Z'),
          },
        ],
      };
    },
  };
  const service = new ReportsService(
    {} as never,
    {} as never,
    {} as never,
    users as never,
    {} as never,
    {} as never,
  );

  const report = await service.generate(
    'users',
    {
      skipCount: '35',
      maxResultCount: '1000',
      searchStr: 'Иванов',
      searchFullName: 'Иванов Иван',
      searchJobPost: 'Юрист',
      searchTenantShortName: 'Клиент',
      searchActualizationTime: '2026-06-02',
      searchResponsibleManagerId: '00000000-0000-4000-8000-000000000001',
      sorting: 'fullName asc',
    },
    {} as never,
  );

  assert.deepEqual(
    {
      skipCount: listInput?.skipCount,
      maxResultCount: listInput?.maxResultCount,
      searchStr: listInput?.searchStr,
      searchFullName: listInput?.searchFullName,
      searchJobPost: listInput?.searchJobPost,
      searchTenantShortName: listInput?.searchTenantShortName,
      searchActualizationTime: listInput?.searchActualizationTime,
      searchResponsibleManagerId: listInput?.searchResponsibleManagerId,
      sorting: listInput?.sorting,
    },
    {
      skipCount: 0,
      maxResultCount: 100,
      searchStr: 'Иванов',
      searchFullName: 'Иванов Иван',
      searchJobPost: 'Юрист',
      searchTenantShortName: 'Клиент',
      searchActualizationTime: '2026-06-02',
      searchResponsibleManagerId: '00000000-0000-4000-8000-000000000001',
      sorting: undefined,
    },
  );
  assert.match(report.fileName, /^Отчёт по пользователям от \d{2}\.\d{2}\.\d{4}\.xlsx$/);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    report.bytes as unknown as Parameters<typeof workbook.xlsx.load>[0],
  );
  const sheet = workbook.worksheets[0]!;
  const rowValues = (row: number) =>
    [1, 2, 3, 4, 5].map((column) => sheet.getRow(row).getCell(column).value);
  assert.match(sheet.name, /^Пользователи \d{2}\.\d{2}\.\d{4} \d{2}_\d{2}/);
  assert.equal(sheet.name.length, 31);
  assert.deepEqual(rowValues(1), [
    'ФИО',
    'Должность',
    'Направление деятельности',
    'Наименование клиента',
    'Актуализация',
  ]);
  assert.deepEqual(rowValues(2), [
    'Иванов Иван Иванович',
    'Юрист',
    '',
    'Клиент',
    '02.06.2026',
  ]);
  assert.equal(sheet.getRow(3).getCell(5).value, '01.01.0001');
  assert.equal(sheet.getColumn(1).width, 25);
  assert.equal(sheet.getColumn(5).width, 15);
});
