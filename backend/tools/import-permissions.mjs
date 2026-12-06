import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const directory = resolve(
  root,
  'KV.Server/src/KV.Server.Application.Contracts/Permissions',
);
const files = (await readdir(directory, { recursive: true }))
  .filter((x) => x.endsWith('.cs'))
  .sort();
const expressions = new Map(),
  sources = [],
  permissions = [];
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, '');
for (const file of files) {
  const text = await readFile(resolve(directory, file), 'utf8');
  sources.push({
    file: relative(root, resolve(directory, file)).replaceAll('\\', '/'),
    sha256: createHash('sha256')
      .update(text.replaceAll('\r\n', '\n').trimEnd())
      .digest('hex'),
  });
  const code = strip(text);
  const outer = code.match(/public\s+(?:static\s+)?class\s+(\w+)/)?.[1];
  if (!outer || !file.endsWith('Permissions.cs')) continue;
  const group = code.match(/const string GroupName\s*=\s*"([^"]+)"/)?.[1];
  if (!group) continue;
  const nested = code
    .match(/public static class (\w+)\s*\{/g)
    ?.at(-1)
    ?.match(/class (\w+)/)?.[1];
  for (const [, name, expr] of code.matchAll(
    /public const string (\w+)\s*=\s*([^;]+);/g,
  )) {
    const value = expr
      .split('+')
      .map((part) => {
        const p = part.trim();
        if (p.startsWith('"') && p.endsWith('"')) return JSON.parse(p);
        if (p === 'GroupName' || p === 'Default') return group;
        throw new Error(`Unsupported constant: ${file}: ${expr}`);
      })
      .join('');
    expressions.set(`${outer}.${name === 'GroupName' ? '' : nested + '.'}${name}`, value);
  }
}
for (const file of files.filter((x) => x.endsWith('DefinitionProvider.cs'))) {
  const code = strip(await readFile(resolve(directory, file), 'utf8'));
  for (const [, expr, args] of code.matchAll(
    /\.(?:AddPermission|AddChild)\(\s*([\w.]+),([\s\S]*?)\);/g,
  )) {
    const name = expressions.get(expr);
    if (!name) throw new Error(`Unresolved permission: ${expr}`);
    const side = args.includes('MultiTenancySides.Host')
      ? 'host'
      : args.includes('MultiTenancySides.Tenant')
        ? 'tenant'
        : 'both';
    permissions.push({
      name,
      side,
      source: relative(root, resolve(directory, file)).replaceAll('\\', '/'),
    });
  }
}
const customerFile =
  'KV.Server/src/KV.Server.Application/Customers/CrudCustomerAppService.cs';
const customer = await readFile(resolve(root, customerFile), 'utf8');
sources.push({
  file: customerFile,
  sha256: createHash('sha256')
    .update(customer.replaceAll('\r\n', '\n').trimEnd())
    .digest('hex'),
});
const clientPermissions = [
  ...customer.matchAll(
    /SetForRoleAsync\(UserRoleConstants.CLIENT_ROLE,\s*([\w.]+), true\)/g,
  ),
].map(([, expr]) => {
  if (!expressions.has(expr)) throw new Error(`Unresolved client grant: ${expr}`);
  return expressions.get(expr);
});
if (permissions.length !== 92 || clientPermissions.length !== 11) {
  // Fail closed if the original source changes; inspect before accepting new counts.
  throw new Error(
    `Original definitions changed: ${permissions.length} permissions, ${clientPermissions.length} client grants. Inspect before updating the importer.`,
  );
}
const output = {
  sources,
  permissions: permissions.sort((a, b) => a.name.localeCompare(b.name, 'en')),
  clientPermissions,
};
await writeFile(
  resolve(root, 'backend/src/access/legacy-permissions.json'),
  JSON.stringify(output, null, 2) + '\n',
);
console.log(
  `Generated ${permissions.length} permission definitions; ${clientPermissions.length} client grants.`,
);
