import { readFile, writeFile } from 'node:fs/promises';

// Run once after the first introspection. @map / @@map preserve physical names.
// Future db pull runs preserve these mappings; do not regenerate them blindly.
const file = 'prisma/schema.prisma';
const source = await readFile(file, 'utf8');
const modelNames = {
  AbpUsers: 'User',
  AbpRoles: 'Role',
  AbpUserRoles: 'UserRole',
  AbpPermissionGrants: 'PermissionGrant',
  AbpSettings: 'Setting',
  AbpSecurityLogs: 'SecurityLog',
  AbpTenants: 'Tenant',
  CustomerUserProfiles: 'CustomerProfile',
  TenantProfiles: 'Organization',
  EmployeeProfiles: 'EmployeeProfile',
  auth_sessions: 'AuthSession',
  login_limits: 'LoginLimit',
  schema_migrations: 'SchemaMigration',
};

function camelCase(name) {
  if (name.includes('_')) {
    return name.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
  }
  return name
    .replace(/^[A-Z]+(?=[A-Z][a-z]|$)/, (letters) => letters.toLowerCase())
    .replace(/^[A-Z]/, (letter) => letter.toLowerCase());
}

const result = source.replace(
  /^model (\w+) \{\n([\s\S]*?)^\}/gm,
  (block, originalName, body) => {
    if (body.includes('@@map(') || body.includes('@map(')) {
      throw new Error(
        `Model ${originalName} is already mapped. Re-introspect without this helper.`,
      );
    }
    const fields = new Map();
    for (const line of body.split('\n')) {
      const field = line.match(/^\s+(\w+)\s+(\w+)(\[\]|\?)?(?:\s|$)/);
      if (field) fields.set(field[1], camelCase(field[1]));
    }
    const lines = body.split('\n').map((line) => {
      const field = line.match(/^(\s+)(\w+)(\s+)(\w+)(\[\]|\?)?(.*)$/);
      if (field && fields.has(field[2])) {
        const [, indent, name, space, type, suffix = '', attributes] = field;
        const renamed = fields.get(name);
        // Scalar columns need @map. Relation fields do not represent DB columns.
        const isRelation =
          /^\w+$/.test(type) &&
          (source.includes(`model ${type} {`) || source.includes(`enum ${type} {`));
        const mapping = renamed !== name && !isRelation ? ` @map("${name}")` : '';
        return `${indent}${renamed}${space}${modelNames[type] ?? type}${suffix}${attributes}${mapping}`;
      }
      return line;
    });
    // Replace field references inside model/index/relation attributes, but never
    // touch quoted physical constraint names or references into another model.
    let mapped = lines
      .join('\n')
      .replace(
        /(fields:\s*\[|@@(?:id|index|unique)\(\[)([^\]]+)(\])/g,
        (_, prefix, names, suffix) =>
          prefix + names.replace(/\b\w+\b/g, (name) => fields.get(name) ?? name) + suffix,
      );
    mapped = mapped.replace(
      /references:\s*\[([^\]]+)\]/g,
      (_, names) => 'references: [' + names.replace(/\b\w+\b/g, camelCase) + ']',
    );
    const name = modelNames[originalName] ?? originalName;
    if (name !== originalName) mapped += `  @@map("${originalName}")\n`;
    return `model ${name} {\n${mapped}}`;
  },
);

await writeFile(file, result);
console.log(
  'Prisma models mapped to readable TypeScript names; physical SQL names preserved.',
);
