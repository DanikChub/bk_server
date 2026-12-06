import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { PrismaService } from '../database/prisma.service';
import { lockResource } from '../database/transaction-locks';
import { allowedOnSide, permissionDefinitions } from '../access/permissions';
import { AuthService } from './auth.service';
import { IdentitySettingsService } from './identity-settings.service';

export async function bootstrap(database: DatabaseService, env = process.env) {
  const userName = env.BOOTSTRAP_USERNAME;
  const email = env.BOOTSTRAP_EMAIL;
  const password = env.BOOTSTRAP_PASSWORD;

  if (
    !userName ||
    !/^[a-zA-Z0-9\-._@+]{1,256}$/.test(userName) ||
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 256 ||
    !password ||
    password.length > 1024
  ) {
    throw new Error(
      'Set BOOTSTRAP_USERNAME, BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD; no default credentials exist.',
    );
  }

  await database.assertReady();
  const prisma = new PrismaService(database);
  const settings = new IdentitySettingsService(prisma);
  const auth = new AuthService(prisma, settings);

  try {
    return await prisma.transaction(async (transaction) => {
      await lockResource(transaction, 'bootstrap:host');

      const existingUser = await transaction.user.findFirst({
        where: { tenantId: null, isDeleted: false },
        select: { id: true },
      });
      if (existingUser) {
        throw new Error(
          'Host users already exist. Bootstrap is only for initial setup; existing accounts were not modified.',
        );
      }

      await settings.validatePassword(password, null, transaction);
      const policy = await settings.load(null, transaction);
      const id = randomUUID();

      await auth.insertUser(transaction, {
        id,
        tenantId: null,
        userName,
        email,
        password,
        name: 'Administrator',
        lockoutEnabled: policy.lockoutNewUsers,
        creatorId: null,
      });

      let role = await transaction.role.findFirst({
        where: { tenantId: null, normalizedName: 'ADMIN' },
      });
      if (!role) {
        role = await transaction.role.create({
          data: {
            id: randomUUID(),
            tenantId: null,
            name: 'admin',
            normalizedName: 'ADMIN',
            isDefault: false,
            isStatic: true,
            isPublic: true,
            extraProperties: '{}',
            concurrencyStamp: randomUUID(),
          },
        });
      }

      await transaction.userRole.create({
        data: { userId: id, roleId: role.id, tenantId: null },
      });

      const permissions = permissionDefinitions.filter((permission) =>
        allowedOnSide(permission.name, null),
      );
      for (const permission of permissions) {
        const grant = {
          tenantId: null,
          name: permission.name,
          providerName: 'R',
          providerKey: 'admin',
        };
        const exists = await transaction.permissionGrant.findFirst({ where: grant });
        if (!exists) {
          await transaction.permissionGrant.create({
            data: { id: randomUUID(), ...grant },
          });
        }
      }

      await auth.securityLog(transaction, 'BootstrapAdmin', undefined, {
        id,
        tenantId: null,
        userName,
      });
      console.log('Initial host administrator created. Credentials were not logged.');
      return id;
    });
  } finally {
    await prisma.$disconnect();
  }
}
