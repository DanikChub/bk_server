import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  customerDirectoryExportHref,
  customerDirectoryQuery,
  type CustomerDirectoryFilters,
} from '../src/views/customers/model/customer-directory';

const filters: CustomerDirectoryFilters = {
  longName: '  Полное название  ',
  shortName: 'Короткое',
  address: 'Москва',
  region: 'Поволжье',
  servicePackageId: 'package-id',
  responsibleManager: 'Иванов',
  status: 'inactive',
};

test('customer list and XLSX keep the legacy Search.* filters aligned', () => {
  const query = new URLSearchParams(
    customerDirectoryQuery(' ИНН 123 ', filters, 'manager-identity-id', 2, 25),
  );
  assert.equal(query.get('searchStr'), 'ИНН 123');
  assert.equal(query.get('searchLongName'), 'Полное название');
  assert.equal(query.get('searchShortName'), 'Короткое');
  assert.equal(query.get('searchAddress'), 'Москва');
  assert.equal(query.get('searchRegion'), 'Поволжье');
  assert.equal(query.get('searchServicePackageId'), 'package-id');
  assert.equal(query.get('searchResponsibleManager'), 'Иванов');
  assert.equal(query.get('searchResponsibleManagerId'), 'manager-identity-id');
  assert.equal(query.get('searchByActive'), 'inactive');
  assert.equal(query.get('requireContractForActive'), 'true');
  assert.equal(query.get('skipCount'), '50');
  assert.equal(query.get('maxResultCount'), '25');
  assert.equal(query.get('sorting'), 'shortName asc');

  const href = customerDirectoryExportHref('ИНН 123', filters, 'manager-identity-id');
  const exportQuery = new URLSearchParams(href.split('?')[1]);
  assert.equal(exportQuery.get('Search.SearchStr'), 'ИНН 123');
  assert.equal(exportQuery.get('Search.ResponsibleManagerId'), 'manager-identity-id');
  assert.equal(exportQuery.get('Search.Address'), 'Москва');
  assert.equal(exportQuery.get('Search.Region'), 'Поволжье');
  assert.equal(exportQuery.get('Search.ServicePackage'), 'package-id');
  assert.equal(exportQuery.get('Search.SearchByActive'), 'inactive');
  assert.equal(exportQuery.get('requireContractForActive'), 'true');
});

test('empty customer filters produce no filter query values', () => {
  const empty: CustomerDirectoryFilters = {
    longName: '',
    shortName: '',
    address: '',
    region: '',
    servicePackageId: '',
    responsibleManager: '',
  };
  const query = new URLSearchParams(customerDirectoryQuery('', empty, undefined, 0, 10));
  assert.equal(query.has('searchStr'), false);
  assert.equal(query.has('searchResponsibleManagerId'), false);
  assert.equal(query.has('searchRegion'), false);
  assert.equal(query.has('searchServicePackageId'), false);
  assert.equal(query.get('skipCount'), '0');
});

test('responsible manager filter preserves whitespace for the legacy exact comparison', () => {
  const withWhitespace = { ...filters, responsibleManager: ' Иванов ' };
  const query = new URLSearchParams(
    customerDirectoryQuery('', withWhitespace, undefined, 0, 10),
  );
  assert.equal(query.get('searchResponsibleManager'), ' Иванов ');

  const exportQuery = new URLSearchParams(
    customerDirectoryExportHref('', withWhitespace).split('?')[1],
  );
  assert.equal(exportQuery.get('Search.ResponsibleManager'), ' Иванов ');
});
