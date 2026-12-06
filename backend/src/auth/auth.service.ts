import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { configuration } from '../config';
import { DataClient, PrismaService, TransactionClient } from '../database/prisma.service';
import { lockOrganization, lockResource, lockUser } from '../database/transaction-locks';
import { allowedOnSide, clientPermissions } from '../access/permissions';
import { IdentitySettingsService } from './identity-settings.service';
import {
  ChangePasswordDto,
  CompletePasswordResetDto,
  LoginDto,
  RegisterDto,
  RequestPasswordResetDto,
} from './auth.dto';
import { CreateIdentityUserInput, IdentityUser, Principal } from './auth.types';
import { hashPassword, verifyPassword } from './password';
import {
  createAuthenticatorUri,
  generateAuthenticatorKey,
  generateRecoveryCodes,
  verifyAuthenticatorCode,
} from './totp';
import { CurrentUserResponse, LoginResponse, RegisterResponse } from './auth.responses';

export const tokenHash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

function credentialsError() {
  return new UnauthorizedException({
    code: 'INVALID_CREDENTIALS',
    message: 'Неверный логин или пароль, либо вход недоступен.',
  });
}

@Injectable()
export class AuthService {
  private readonly dummyHash = hashPassword(randomBytes(32).toString('hex'));

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: IdentitySettingsService,
  ) {}

  async rateLimit(key: string, maximum = 30, seconds = 60) {
    const keyHash = tokenHash(key);
    const attempts = await this.prisma.transaction(async (transaction) => {
      // Serialize this one counter across all API processes, including its first insert.
      await lockResource(transaction, `rate-limit:${keyHash}`);

      const counter = await transaction.loginLimit.findUnique({ where: { keyHash } });
      const now = new Date();
      const windowExpired =
        !counter || counter.windowStart.getTime() < now.getTime() - seconds * 1000;

      const updated = await transaction.loginLimit.upsert({
        where: { keyHash },
        create: { keyHash, windowStart: now, attempts: 1 },
        update: windowExpired
          ? { windowStart: now, attempts: 1 }
          : { attempts: { increment: 1 } },
      });

      return updated.attempts;
    });

    if (attempts > maximum) {
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Слишком много попыток. Повторите позже.',
        },
        429,
      );
    }
  }

  async securityLog(
    client: DataClient,
    action: string,
    user?: IdentityUser,
    actor?: Pick<Principal, 'id' | 'tenantId' | 'userName'>,
    details: {
      targetId?: string;
      permission?: string;
      permissionCount?: number;
      name?: string;
      previousName?: string;
    } = {},
  ) {
    await client.securityLog.create({
      data: {
        id: randomUUID(),
        tenantId: user?.tenantId ?? actor?.tenantId ?? null,
        applicationName: 'consulting-nest',
        identity: 'Identity',
        action,
        userId: user?.id ?? actor?.id ?? null,
        userName: user?.userName ?? actor?.userName ?? null,
        creationTime: new Date(),
        extraProperties: JSON.stringify(details),
        concurrencyStamp: randomUUID(),
      },
    });
  }

  async principal(
    user: IdentityUser,
    client: DataClient = this.prisma,
  ): Promise<Principal> {
    const assignments = await client.userRole.findMany({
      where: { userId: user.id, tenantId: user.tenantId },
      select: { roleId: true },
    });

    const roles = await client.role.findMany({
      where: {
        id: { in: assignments.map((assignment) => assignment.roleId) },
        tenantId: user.tenantId,
      },
      select: { name: true },
      orderBy: { name: 'asc' },
    });
    const roleNames = roles.map((role) => role.name);

    const grants = await client.permissionGrant.findMany({
      where: {
        tenantId: user.tenantId,
        OR: [
          { providerName: 'U', providerKey: user.id },
          { providerName: 'R', providerKey: { in: roleNames } },
        ],
      },
      distinct: ['name'],
      select: { name: true },
    });

    const policy = await this.settings.load(user.tenantId, client);
    const lastPasswordChange = user.lastPasswordChangeTime ?? user.creationTime;
    const passwordExpired =
      policy.forcePeriodicPasswordChange &&
      policy.passwordChangePeriodDays > 0 &&
      lastPasswordChange.getTime() + policy.passwordChangePeriodDays * 86400000 <
        Date.now();

    return {
      id: user.id,
      tenantId: user.tenantId,
      userName: user.userName,
      email: user.email,
      name: user.name,
      surname: user.surname,
      phoneNumber: user.phoneNumber,
      roles: roleNames,
      permissions: grants
        .map((grant) => grant.name)
        .filter((permission) => allowedOnSide(permission, user.tenantId))
        .sort(),
      mustChangePassword: user.shouldChangePasswordOnNextLogin || passwordExpired,
    };
  }

  async login(input: LoginDto, ip: string): Promise<LoginResponse> {
    await this.rateLimit(`login-ip:${ip}`);

    const tenantId = input.tenantId ?? null;
    const policy = await this.settings.load(tenantId);

    const outcome = await this.prisma.transaction(async (transaction) => {
      const user = await this.findLoginUser(transaction, input.userName, tenantId);

      if (!user || !this.canUsePassword(user)) {
        await verifyPassword(input.password, await this.dummyHash);
        await this.securityLog(transaction, 'LoginFailed', user ?? undefined);
        return { error: credentialsError() };
      }

      const password = await verifyPassword(input.password, user.passwordHash);

      if (!password.valid) {
        if (user.lockoutEnabled) {
          const failureCount = user.accessFailedCount + 1;
          const lockedOut = failureCount >= policy.lockoutAttempts;

          await transaction.user.update({
            where: { id: user.id },
            data: {
              accessFailedCount: lockedOut ? 0 : failureCount,
              lockoutEnd: lockedOut
                ? new Date(Date.now() + policy.lockoutSeconds * 1000)
                : user.lockoutEnd,
              concurrencyStamp: randomUUID(),
              entityVersion: { increment: 1 },
            },
          });
        }

        // Return the failure AFTER committing its counter and security log.
        await this.securityLog(transaction, 'LoginFailed', user);
        return { error: credentialsError() };
      }

      if (user.twoFactorEnabled) {
        const secondFactor = await this.verifySecondFactor(
          transaction,
          user,
          input.authenticatorCode,
        );
        if (!secondFactor.valid) {
          if (input.authenticatorCode) {
            const failureCount = user.accessFailedCount + 1;
            const lockedOut = failureCount >= policy.lockoutAttempts;
            await transaction.user.update({
              where: { id: user.id },
              data: {
                accessFailedCount: lockedOut ? 0 : failureCount,
                lockoutEnd: lockedOut
                  ? new Date(Date.now() + policy.lockoutSeconds * 1000)
                  : user.lockoutEnd,
                concurrencyStamp: randomUUID(),
                entityVersion: { increment: 1 },
              },
            });
            await this.securityLog(transaction, 'LoginFailed', user);
          }
          return {
            error: new UnauthorizedException({
              code: 'TWO_FACTOR_REQUIRED',
              message:
                secondFactor.channel === 'authenticator'
                  ? 'Введите действующий код из приложения аутентификации.'
                  : input.authenticatorCode
                    ? 'Введите действующий код из письма.'
                    : 'Код входа отправлен на подтверждённую почту.',
            }),
          };
        }
      }

      if (!this.confirmationsSatisfied(user, policy)) {
        return {
          error: new ForbiddenException({
            code: 'CONFIRMATION_REQUIRED',
            message: 'Требуется подтверждение учётной записи.',
          }),
        };
      }

      await transaction.user.update({
        where: { id: user.id },
        data: {
          accessFailedCount: 0,
          lockoutEnd: null,
          passwordHash: password.rehash
            ? await hashPassword(input.password)
            : user.passwordHash,
          concurrencyStamp: randomUUID(),
          entityVersion: { increment: 1 },
        },
      });

      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + configuration().sessionTtl * 1000);

      await transaction.authSession.create({
        data: {
          tokenHash: tokenHash(token),
          userId: user.id,
          tenantId,
          securityStamp: user.securityStamp,
          expiresAt,
        },
      });
      await this.securityLog(transaction, 'LoginSucceeded', user);

      return {
        tokenType: 'Bearer',
        token,
        expiresAt: expiresAt.toISOString(),
        user: await this.principal(user, transaction),
      };
    });

    if ('error' in outcome) {
      throw outcome.error;
    }

    return outcome;
  }

  private async findLoginUser(
    transaction: TransactionClient,
    userName: string,
    tenantId: string | null,
  ): Promise<IdentityUser | null> {
    if (tenantId) {
      const tenant = await transaction.tenant.findFirst({
        where: { id: tenantId, isDeleted: false },
        select: { id: true },
      });
      if (!tenant) {
        return null;
      }
    }

    const scope = { tenantId, isDeleted: false };
    const normalizedLogin = userName.toUpperCase();
    const byName = await transaction.user.findFirst({
      where: { ...scope, normalizedUserName: normalizedLogin },
    });
    const candidate =
      byName ??
      (await transaction.user.findFirst({
        where: { ...scope, normalizedEmail: normalizedLogin },
      }));

    if (!candidate) {
      return null;
    }

    await lockUser(transaction, candidate.id);

    // Re-read AFTER taking the row lock: a parallel login may have just
    // incremented AccessFailedCount or changed the password/security stamp.
    return transaction.user.findFirst({ where: { id: candidate.id, ...scope } });
  }

  private canUsePassword(user: IdentityUser): boolean {
    const lockedOut =
      user.lockoutEnabled && user.lockoutEnd !== null && user.lockoutEnd > new Date();

    return user.isActive && !user.isDeleted && !user.isExternal && !lockedOut;
  }

  private confirmationsSatisfied(
    user: IdentityUser,
    policy: Awaited<ReturnType<IdentitySettingsService['load']>>,
  ): boolean {
    const emailAccepted = !policy.confirmedEmail || user.emailConfirmed;
    const phoneAccepted = !policy.confirmedPhone || user.phoneNumberConfirmed;
    return emailAccepted && phoneAccepted;
  }

  private async contactEmailAddress(transaction: TransactionClient, user: IdentityUser) {
    const customer = await transaction.customerProfile.findFirst({
      where: { identityUserId: user.id },
      select: { email: true },
    });
    if (customer) return customer.email?.trim() || null;

    const employee = await transaction.employeeProfile.findFirst({
      where: { identityUserId: user.id },
      select: { email: true },
    });
    if (employee) return employee.email?.trim() || null;

    if (user.email.toLowerCase().endsWith('@kv.system')) return null;
    return user.email.trim() || null;
  }

  private async confirmedContactEmail(
    transaction: TransactionClient,
    user: IdentityUser,
  ) {
    const email = await this.contactEmailAddress(transaction, user);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;

    const customer = await transaction.customerProfile.findFirst({
      where: { identityUserId: user.id },
      select: { id: true },
    });
    const employee = customer
      ? null
      : await transaction.employeeProfile.findFirst({
          where: { identityUserId: user.id },
          select: { id: true },
        });
    if (!customer && !employee) return user.emailConfirmed ? email : null;

    const confirmed = await transaction.abpUserTokens.findUnique({
      where: {
        userId_loginProvider_name: {
          userId: user.id,
          loginProvider: '[KVServer]',
          name: 'ConfirmedContactEmail',
        },
      },
      select: { value: true },
    });
    return confirmed?.value?.toLowerCase() === email.toLowerCase() ? email : null;
  }

  async requestContactEmailConfirmation(principal: Principal) {
    await this.rateLimit(`contact-email:${principal.id}`, 5, 600);
    return this.prisma.transaction(async (transaction) => {
      const user = await this.loadAccountForSecondFactor(transaction, principal);
      const email = await this.contactEmailAddress(transaction, user);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new ConflictException('Для этой учётной записи не задан контактный email.');
      }
      if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) {
        throw new ConflictException('Отправка email не настроена.');
      }

      const code = String(randomInt(100_000, 1_000_000));
      const codeHash = createHash('sha256')
        .update(`${user.id}:contact-email:${email.toLowerCase()}:${code}`)
        .digest('hex');
      const pending = JSON.stringify({
        email,
        codeHash,
        expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      });
      await transaction.abpUserTokens.upsert({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[KVServer]',
            name: 'ContactEmailConfirmation',
          },
        },
        create: {
          userId: user.id,
          tenantId: user.tenantId,
          loginProvider: '[KVServer]',
          name: 'ContactEmailConfirmation',
          value: pending,
        },
        update: { tenantId: user.tenantId, value: pending },
      });
      const payload = JSON.stringify({
        to: email,
        subject: 'Подтверждение контактного адреса — ИПС Консалтинг',
        text: `Код подтверждения: ${code}. Действителен 30 минут. Никому не сообщайте код.`,
      });
      await transaction.$executeRaw`
        INSERT INTO public."NextJobs" ("Id", "Kind", "Payload")
        VALUES (${randomUUID()}::uuid, 'email.send', ${payload}::jsonb)
      `;
      await this.securityLog(
        transaction,
        'ContactEmailConfirmationRequested',
        user,
        principal,
      );
      return { sent: true };
    });
  }

  async contactEmailStatus(principal: Principal) {
    return this.prisma.transaction(async (transaction) => {
      const user = await this.loadAccountForSecondFactor(transaction, principal);
      const email = await this.contactEmailAddress(transaction, user);
      const confirmedEmail = await this.confirmedContactEmail(transaction, user);
      return { email, confirmed: Boolean(email && confirmedEmail) };
    });
  }

  async confirmContactEmail(code: string, principal: Principal) {
    await this.rateLimit(`contact-email-confirm:${principal.id}`, 10, 600);
    return this.prisma.transaction(async (transaction) => {
      const user = await this.loadAccountForSecondFactor(transaction, principal);
      const pending = await transaction.abpUserTokens.findUnique({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[KVServer]',
            name: 'ContactEmailConfirmation',
          },
        },
        select: { value: true },
      });
      let confirmation: { email?: string; codeHash?: string; expiresAt?: string } = {};
      try {
        confirmation = pending?.value ? JSON.parse(pending.value) : {};
      } catch {
        confirmation = {};
      }
      const currentEmail = await this.contactEmailAddress(transaction, user);
      const expectedHash = confirmation.email
        ? createHash('sha256')
            .update(
              `${user.id}:contact-email:${confirmation.email.toLowerCase()}:${code}`,
            )
            .digest('hex')
        : '';
      const expectedHashBytes = Buffer.from(expectedHash, 'hex');
      const storedHashBytes = /^[a-f0-9]{64}$/.test(confirmation.codeHash ?? '')
        ? Buffer.from(confirmation.codeHash!, 'hex')
        : Buffer.alloc(0);
      const valid =
        Boolean(currentEmail) &&
        confirmation.email?.toLowerCase() === currentEmail?.toLowerCase() &&
        confirmation.expiresAt !== undefined &&
        Date.parse(confirmation.expiresAt) > Date.now() &&
        expectedHashBytes.length > 0 &&
        expectedHashBytes.length === storedHashBytes.length &&
        timingSafeEqual(expectedHashBytes, storedHashBytes);
      if (!valid || !confirmation.email) {
        throw new UnauthorizedException({
          code: 'INVALID_CONTACT_EMAIL_CODE',
          message: 'Код подтверждения неверен или истёк.',
        });
      }

      await transaction.abpUserTokens.upsert({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[KVServer]',
            name: 'ConfirmedContactEmail',
          },
        },
        create: {
          userId: user.id,
          tenantId: user.tenantId,
          loginProvider: '[KVServer]',
          name: 'ConfirmedContactEmail',
          value: confirmation.email,
        },
        update: { tenantId: user.tenantId, value: confirmation.email },
      });
      await transaction.abpUserTokens.delete({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[KVServer]',
            name: 'ContactEmailConfirmation',
          },
        },
      });
      await this.securityLog(transaction, 'ContactEmailConfirmed', user, principal);
      return { confirmed: true };
    });
  }

  private async emailMfa(
    transaction: TransactionClient,
    user: IdentityUser,
    code?: string,
  ) {
    if (code) {
      const codeHash = createHash('sha256')
        .update(`${user.id}:email-mfa:${code}`)
        .digest('hex');
      const consumed = await transaction.$queryRaw<Array<{ userId: string }>>(
        Prisma.sql`
          DELETE FROM public."NextRecoveryTokens"
          WHERE "TokenHash" = ${codeHash}
            AND "UserId" = ${user.id}::uuid
            AND "Purpose" = 'email-mfa'
            AND "ExpiresAt" > now()
            AND "SecurityStamp" IS NOT DISTINCT FROM ${user.securityStamp}
          RETURNING "UserId" AS "userId"
        `,
      );
      return consumed.length > 0;
    }

    const email = await this.confirmedContactEmail(transaction, user);
    if (!process.env.SMTP_HOST || !process.env.SMTP_FROM || !email) {
      throw new ConflictException('Вход по почте не настроен для этой учётной записи.');
    }

    const oneTimeCode = String(randomInt(100_000, 1_000_000));
    const codeHash = createHash('sha256')
      .update(`${user.id}:email-mfa:${oneTimeCode}`)
      .digest('hex');
    await transaction.$executeRaw`
      DELETE FROM public."NextRecoveryTokens"
      WHERE "UserId" = ${user.id}::uuid AND "Purpose" = 'email-mfa'
    `;
    await transaction.$executeRaw`
      INSERT INTO public."NextRecoveryTokens"
        ("TokenHash", "UserId", "Purpose", "SecurityStamp", "ExpiresAt")
      VALUES (
        ${codeHash}, ${user.id}::uuid, 'email-mfa', ${user.securityStamp},
        now() + interval '5 minutes'
      )
    `;
    const payload = JSON.stringify({
      to: email,
      subject: 'Код входа — ИПС Консалтинг',
      text: `Ваш код входа: ${oneTimeCode}. Действителен 5 минут. Никому не сообщайте код.`,
    });
    await transaction.$executeRaw`
      INSERT INTO public."NextJobs" ("Id", "Kind", "Payload")
      VALUES (${randomUUID()}::uuid, 'email.send', ${payload}::jsonb)
    `;
    return false;
  }

  private async verifySecondFactor(
    transaction: TransactionClient,
    user: IdentityUser,
    code?: string,
  ) {
    const authenticator = await transaction.abpUserTokens.findUnique({
      where: {
        userId_loginProvider_name: {
          userId: user.id,
          loginProvider: '[AspNetUserStore]',
          name: 'AuthenticatorKey',
        },
      },
      select: { value: true },
    });

    if (authenticator?.value) {
      return {
        valid: Boolean(
          code &&
          (verifyAuthenticatorCode(authenticator.value, code) ||
            (await this.redeemRecoveryCode(transaction, user.id, code))),
        ),
        channel: 'authenticator' as const,
      };
    }

    const valid = await this.emailMfa(transaction, user, code);
    return { valid, channel: 'email' as const };
  }

  private async redeemRecoveryCode(
    transaction: TransactionClient,
    userId: string,
    code: string,
  ) {
    const stored = await transaction.abpUserTokens.findUnique({
      where: {
        userId_loginProvider_name: {
          userId,
          loginProvider: '[AspNetUserStore]',
          name: 'RecoveryCodes',
        },
      },
      select: { value: true },
    });
    const codes = stored?.value?.split(';').filter(Boolean) ?? [];
    if (!codes.includes(code)) return false;

    const remaining = codes.filter((candidate) => candidate !== code);
    if (remaining.length === 0) {
      await transaction.abpUserTokens.delete({
        where: {
          userId_loginProvider_name: {
            userId,
            loginProvider: '[AspNetUserStore]',
            name: 'RecoveryCodes',
          },
        },
      });
    } else {
      await transaction.abpUserTokens.update({
        where: {
          userId_loginProvider_name: {
            userId,
            loginProvider: '[AspNetUserStore]',
            name: 'RecoveryCodes',
          },
        },
        data: { value: remaining.join(';') },
      });
    }
    return true;
  }

  private async loadAccountForSecondFactor(
    transaction: TransactionClient,
    principal: Principal,
  ) {
    await lockUser(transaction, principal.id);
    const user = await transaction.user.findFirst({
      where: { id: principal.id, isActive: true, isDeleted: false, isExternal: false },
    });
    if (!user || user.tenantId !== principal.tenantId) {
      throw new UnauthorizedException('Сессия недействительна или истекла.');
    }
    return user;
  }

  async twoFactorStatus(principal: Principal) {
    return this.prisma.transaction(async (transaction) => {
      const user = await this.loadAccountForSecondFactor(transaction, principal);
      const [authenticator, recovery] = await Promise.all([
        transaction.abpUserTokens.findUnique({
          where: {
            userId_loginProvider_name: {
              userId: user.id,
              loginProvider: '[AspNetUserStore]',
              name: 'AuthenticatorKey',
            },
          },
          select: { value: true },
        }),
        transaction.abpUserTokens.findUnique({
          where: {
            userId_loginProvider_name: {
              userId: user.id,
              loginProvider: '[AspNetUserStore]',
              name: 'RecoveryCodes',
            },
          },
          select: { value: true },
        }),
      ]);
      return {
        enabled: user.twoFactorEnabled,
        authenticatorConfigured: Boolean(authenticator?.value),
        recoveryCodesLeft: recovery?.value?.split(';').filter(Boolean).length ?? 0,
      };
    });
  }

  async setupAuthenticator(principal: Principal) {
    return this.prisma.transaction(async (transaction) => {
      const user = await this.loadAccountForSecondFactor(transaction, principal);
      if (user.twoFactorEnabled) {
        throw new ConflictException('Сначала отключите текущую двухфакторную защиту.');
      }

      const secret = generateAuthenticatorKey();
      await transaction.abpUserTokens.upsert({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[AspNetUserStore]',
            name: 'AuthenticatorKey',
          },
        },
        create: {
          userId: user.id,
          tenantId: user.tenantId,
          loginProvider: '[AspNetUserStore]',
          name: 'AuthenticatorKey',
          value: secret,
        },
        update: { tenantId: user.tenantId, value: secret },
      });
      await transaction.abpUserTokens.deleteMany({
        where: {
          userId: user.id,
          loginProvider: '[AspNetUserStore]',
          name: 'RecoveryCodes',
        },
      });
      await this.securityLog(transaction, 'AuthenticatorSetup', user, principal);

      const issuer = process.env.AUTHENTICATOR_ISSUER ?? 'ИПС Консалтинг';
      return {
        secret,
        authenticatorUri: createAuthenticatorUri(secret, user.email, issuer),
      };
    });
  }

  async enableAuthenticator(code: string, principal: Principal) {
    return this.prisma.transaction(async (transaction) => {
      const user = await this.loadAccountForSecondFactor(transaction, principal);
      if (user.twoFactorEnabled) {
        throw new ConflictException('Двухфакторная защита уже включена.');
      }
      const authenticator = await transaction.abpUserTokens.findUnique({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[AspNetUserStore]',
            name: 'AuthenticatorKey',
          },
        },
        select: { value: true },
      });
      if (!authenticator?.value || !verifyAuthenticatorCode(authenticator.value, code)) {
        throw new UnauthorizedException({
          code: 'INVALID_AUTHENTICATOR_CODE',
          message: 'Введите действующий код из приложения аутентификации.',
        });
      }

      const recoveryCodes = generateRecoveryCodes();
      await transaction.user.update({
        where: { id: user.id },
        data: {
          twoFactorEnabled: true,
          concurrencyStamp: randomUUID(),
          entityVersion: { increment: 1 },
          lastModificationTime: new Date(),
          lastModifierId: user.id,
        },
      });
      await transaction.abpUserTokens.upsert({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[AspNetUserStore]',
            name: 'RecoveryCodes',
          },
        },
        create: {
          userId: user.id,
          tenantId: user.tenantId,
          loginProvider: '[AspNetUserStore]',
          name: 'RecoveryCodes',
          value: recoveryCodes.join(';'),
        },
        update: { tenantId: user.tenantId, value: recoveryCodes.join(';') },
      });
      await this.securityLog(transaction, 'AuthenticatorEnabled', user, principal);
      return { enabled: true, recoveryCodes };
    });
  }

  async disableAuthenticator(code: string, principal: Principal) {
    return this.prisma.transaction(async (transaction) => {
      const user = await this.loadAccountForSecondFactor(transaction, principal);
      if (!user.twoFactorEnabled) {
        throw new ConflictException('Двухфакторная защита уже отключена.');
      }
      const authenticator = await transaction.abpUserTokens.findUnique({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[AspNetUserStore]',
            name: 'AuthenticatorKey',
          },
        },
        select: { value: true },
      });
      const valid =
        Boolean(
          authenticator?.value && verifyAuthenticatorCode(authenticator.value, code),
        ) || (await this.redeemRecoveryCode(transaction, user.id, code));
      if (!valid) {
        throw new UnauthorizedException({
          code: 'INVALID_AUTHENTICATOR_CODE',
          message: 'Введите действующий код двухфакторной защиты.',
        });
      }

      await transaction.user.update({
        where: { id: user.id },
        data: {
          twoFactorEnabled: false,
          concurrencyStamp: randomUUID(),
          entityVersion: { increment: 1 },
          lastModificationTime: new Date(),
          lastModifierId: user.id,
        },
      });
      await transaction.abpUserTokens.deleteMany({
        where: {
          userId: user.id,
          loginProvider: '[AspNetUserStore]',
          name: 'RecoveryCodes',
        },
      });
      await this.securityLog(transaction, 'AuthenticatorDisabled', user, principal);
      return { enabled: false };
    });
  }

  async regenerateRecoveryCodes(code: string, principal: Principal) {
    return this.prisma.transaction(async (transaction) => {
      const user = await this.loadAccountForSecondFactor(transaction, principal);
      if (!user.twoFactorEnabled) {
        throw new ConflictException(
          'Включите двухфакторную защиту перед выпуском кодов.',
        );
      }
      const authenticator = await transaction.abpUserTokens.findUnique({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[AspNetUserStore]',
            name: 'AuthenticatorKey',
          },
        },
        select: { value: true },
      });
      const valid =
        Boolean(
          authenticator?.value && verifyAuthenticatorCode(authenticator.value, code),
        ) || (await this.redeemRecoveryCode(transaction, user.id, code));
      if (!valid) {
        throw new UnauthorizedException({
          code: 'INVALID_AUTHENTICATOR_CODE',
          message: 'Введите действующий код двухфакторной защиты.',
        });
      }

      const recoveryCodes = generateRecoveryCodes();
      await transaction.abpUserTokens.upsert({
        where: {
          userId_loginProvider_name: {
            userId: user.id,
            loginProvider: '[AspNetUserStore]',
            name: 'RecoveryCodes',
          },
        },
        create: {
          userId: user.id,
          tenantId: user.tenantId,
          loginProvider: '[AspNetUserStore]',
          name: 'RecoveryCodes',
          value: recoveryCodes.join(';'),
        },
        update: { tenantId: user.tenantId, value: recoveryCodes.join(';') },
      });
      await this.securityLog(transaction, 'RecoveryCodesRegenerated', user, principal);
      return { recoveryCodes };
    });
  }

  async authenticate(token: string) {
    if (/^[a-f0-9]{64}$/.test(token)) {
      return this.authenticateNextSession(token);
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw credentialsError();
    }

    const sessionHash = tokenHash(token);
    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: sessionHash },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Сессия недействительна или истекла.');
    }

    const user = session.user;
    const sessionMatchesUser =
      session.securityStamp === user.securityStamp && session.tenantId === user.tenantId;

    if (!sessionMatchesUser || !this.canUsePassword(user)) {
      throw new UnauthorizedException('Сессия недействительна или истекла.');
    }

    if (user.tenantId) {
      const tenant = await this.prisma.tenant.findFirst({
        where: { id: user.tenantId, isDeleted: false },
        select: { id: true },
      });
      if (!tenant) {
        throw new UnauthorizedException('Сессия недействительна или истекла.');
      }
    }

    const policy = await this.settings.load(user.tenantId);
    if (!this.confirmationsSatisfied(user, policy)) {
      throw new UnauthorizedException('Требуется подтверждение учётной записи.');
    }

    await this.recordPresence(user.id, user.tenantId);

    return { principal: await this.principal(user), sessionHash };
  }

  private async recordPresence(userId: string, tenantId: string | null) {
    await this.prisma.$executeRaw`
      INSERT INTO backend.user_presence (user_id, tenant_id, last_activity_at)
      VALUES (${userId}::uuid, ${tenantId}::uuid, now())
      ON CONFLICT (user_id) DO UPDATE
      SET tenant_id = EXCLUDED.tenant_id, last_activity_at = EXCLUDED.last_activity_at
      WHERE backend.user_presence.last_activity_at < now() - interval '30 seconds'
    `;
  }

  async oidcClaims(accountId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: accountId, isActive: true, isDeleted: false, isExternal: false },
    });
    if (!user || !this.canUsePassword(user)) return undefined;
    if (user.tenantId) {
      const tenant = await this.prisma.tenant.findFirst({
        where: { id: user.tenantId, isDeleted: false },
        select: { id: true },
      });
      if (!tenant) return undefined;
    }
    const policy = await this.settings.load(user.tenantId);
    if (!this.confirmationsSatisfied(user, policy)) return undefined;
    const principal = await this.principal(user);
    if (principal.mustChangePassword) return undefined;
    return {
      sub: principal.id,
      preferred_username: principal.userName,
      email: principal.email,
      email_verified: user.emailConfirmed,
      name: [principal.name, principal.surname].filter(Boolean).join(' ') || undefined,
      given_name: principal.name ?? undefined,
      family_name: principal.surname ?? undefined,
      phone_number: principal.phoneNumber ?? undefined,
      phone_number_verified: user.phoneNumberConfirmed,
      roles: principal.roles,
    };
  }

  private async authenticateNextSession(token: string) {
    const sessionHash = tokenHash(token);
    let rows: Array<{
      userId: string;
      tenantId: string | null;
      securityStamp: string | null;
      expiresAt: Date;
    }>;
    try {
      rows = await this.prisma.$queryRaw(Prisma.sql`
        SELECT "UserId" AS "userId", "TenantId" AS "tenantId",
               "SecurityStamp" AS "securityStamp", "ExpiresAt" AS "expiresAt"
        FROM public."NextSessions"
        WHERE "TokenHash" = ${sessionHash}
        LIMIT 1
      `);
    } catch (error) {
      const prismaError = error as { code?: string; meta?: { code?: string } };
      if (prismaError.code === 'P2010' && prismaError.meta?.code === '42P01') {
        throw new UnauthorizedException('Сессия недействительна или истекла.');
      }
      throw error;
    }

    const session = rows[0];
    if (!session || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Сессия недействительна или истекла.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: session.userId } });
    if (
      !user ||
      session.securityStamp !== user.securityStamp ||
      session.tenantId !== user.tenantId ||
      !this.canUsePassword(user)
    ) {
      throw new UnauthorizedException('Сессия недействительна или истекла.');
    }

    if (user.tenantId) {
      const tenant = await this.prisma.tenant.findFirst({
        where: { id: user.tenantId, isDeleted: false },
        select: { id: true },
      });
      if (!tenant) {
        throw new UnauthorizedException('Сессия недействительна или истекла.');
      }
    }

    await this.recordPresence(user.id, user.tenantId);

    return { principal: await this.principal(user), sessionHash };
  }

  async me(principal: Principal): Promise<CurrentUserResponse> {
    const profile = await this.prisma.customerProfile.findFirst({
      where: { identityUserId: principal.id, tenantId: principal.tenantId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        middleName: true,
        jobPost: true,
        dateOfBirthDay: true,
        email: true,
        userAvatarFileId: true,
      },
    });

    const organization = principal.tenantId
      ? await this.prisma.organization.findFirst({
          where: { id: principal.tenantId, isDeleted: false },
          select: {
            id: true,
            shortName: true,
            longName: true,
            address: true,
            innNumber: true,
            kppNumber: true,
            isActive: true,
          },
        })
      : null;

    return {
      ...principal,
      profile: profile
        ? {
            id: profile.id,
            firstName: profile.firstName,
            lastName: profile.lastName,
            middleName: profile.middleName,
            jobPost: profile.jobPost,
            dateOfBirthDay: profile.dateOfBirthDay,
            email: profile.email,
            avatarFileId: profile.userAvatarFileId,
          }
        : null,
      organization: organization
        ? {
            id: organization.id,
            shortName: organization.shortName,
            longName: organization.longName,
            address: organization.address,
            inn: organization.innNumber,
            kpp: organization.kppNumber,
            isActive: organization.isActive,
          }
        : null,
    };
  }

  async register(input: RegisterDto, actor: Principal): Promise<RegisterResponse> {
    if (actor.tenantId !== null) {
      throw new ForbiddenException();
    }

    try {
      return await this.prisma.transaction((transaction) =>
        this.registerInTransaction(transaction, input, actor),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Логин уже используется.');
      }
      throw error;
    }
  }

  async registerInTransaction(
    transaction: TransactionClient,
    input: RegisterDto,
    actor: Principal,
    options: {
      assignClientRole?: boolean;
      profileEmail?: string | null;
      recordCreationLog?: boolean;
      identityEmail?: string;
      initialTenantId?: string | null;
      passwordPolicyTenantId?: string | null;
      lockoutEnabled?: boolean;
      allowTenantActor?: boolean;
    } = {},
  ): Promise<RegisterResponse> {
    if (actor.tenantId !== null && !options.allowTenantActor) {
      throw new ForbiddenException();
    }

    const initialTenantId = Object.hasOwn(options, 'initialTenantId')
      ? options.initialTenantId!
      : input.tenantId;
    const passwordPolicyTenantId = Object.hasOwn(options, 'passwordPolicyTenantId')
      ? options.passwordPolicyTenantId!
      : input.tenantId;
    const targetTenantId = input.tenantId;
    await lockResource(transaction, `identity:${targetTenantId ?? 'host'}`);
    if (initialTenantId !== targetTenantId) {
      await lockResource(transaction, `identity:${initialTenantId ?? 'host'}`);
    }
    if (
      targetTenantId !== null &&
      !(await lockOrganization(transaction, targetTenantId))
    ) {
      throw new BadRequestException('Организация не найдена.');
    }

    await this.settings.validatePassword(
      input.password,
      passwordPolicyTenantId,
      transaction,
    );
    const policy = await this.settings.load(passwordPolicyTenantId, transaction);
    const identityEmail = options.identityEmail ?? `${input.login}@kv.system`;

    const existingUser = await transaction.user.findFirst({
      where: {
        tenantId: initialTenantId,
        isDeleted: false,
        OR: [
          { normalizedUserName: input.login.toUpperCase() },
          { normalizedEmail: identityEmail.toUpperCase() },
        ],
      },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('Логин уже используется в этой организации.');
    }

    const id = randomUUID();
    await this.insertUser(transaction, {
      id,
      tenantId: initialTenantId,
      userName: input.login,
      email: identityEmail,
      password: input.password,
      name: input.firstName,
      surname: input.lastName,
      phone: input.phoneNumber ?? null,
      lockoutEnabled: options.lockoutEnabled ?? policy.lockoutNewUsers,
      creatorId: actor.id,
    });

    if (initialTenantId !== targetTenantId) {
      await transaction.user.update({
        where: { id },
        data: {
          tenantId: targetTenantId,
          lastModificationTime: new Date(),
          lastModifierId: actor.id,
          concurrencyStamp: randomUUID(),
        },
      });
    }

    await transaction.customerProfile.create({
      data: {
        id,
        identityUserId: id,
        tenantId: targetTenantId,
        firstName: input.firstName,
        lastName: input.lastName,
        middleName: input.middleName ?? '',
        jobPost: input.jobPost ?? null,
        dateOfBirthDay: input.dateOfBirthDay ? new Date(input.dateOfBirthDay) : null,
        email: Object.hasOwn(options, 'profileEmail')
          ? (options.profileEmail ?? null)
          : input.email,
        extraProperties: '{}',
        concurrencyStamp: randomUUID(),
        creationTime: new Date(),
        creatorId: actor.id,
      },
    });

    const roles: string[] = [];
    if (options.assignClientRole !== false && targetTenantId !== null) {
      const role = await this.ensureClientRole(transaction, targetTenantId);
      await transaction.userRole.create({
        data: { userId: id, roleId: role.id, tenantId: targetTenantId },
      });
      roles.push('Клиент');
    }
    if (options.recordCreationLog !== false) {
      await this.securityLog(transaction, 'UserCreated', undefined, actor, {
        targetId: id,
      });
    }

    return {
      id,
      tenantId: targetTenantId,
      userName: input.login,
      email: input.email,
      identityEmail,
      roles,
    };
  }

  async ensureClientRole(transaction: TransactionClient, tenantId: string) {
    let role = await transaction.role.findFirst({
      where: { tenantId, normalizedName: 'КЛИЕНТ' },
    });

    if (!role) {
      role = await transaction.role.create({
        data: {
          id: randomUUID(),
          tenantId,
          name: 'Клиент',
          normalizedName: 'КЛИЕНТ',
          isDefault: false,
          isStatic: false,
          isPublic: false,
          extraProperties: '{}',
          concurrencyStamp: randomUUID(),
        },
      });
    }

    for (const name of clientPermissions) {
      const grant = { tenantId, name, providerName: 'R', providerKey: 'Клиент' };
      const exists = await transaction.permissionGrant.findFirst({ where: grant });
      if (!exists) {
        await transaction.permissionGrant.create({
          data: { id: randomUUID(), ...grant },
        });
      }
    }

    return role;
  }

  async insertUser(transaction: TransactionClient, input: CreateIdentityUserInput) {
    return transaction.user.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        userName: input.userName,
        normalizedUserName: input.userName.toUpperCase(),
        email: input.email,
        normalizedEmail: input.email.toUpperCase(),
        name: input.name ?? null,
        surname: input.surname ?? null,
        phoneNumber: input.phone ?? null,
        passwordHash: await hashPassword(input.password),
        securityStamp: randomUUID(),
        concurrencyStamp: randomUUID(),
        creationTime: new Date(),
        creatorId: input.creatorId,
        isActive: true,
        lockoutEnabled: input.lockoutEnabled,
        extraProperties: '{}',
        lastPasswordChangeTime: new Date(),
      },
    });
  }

  async logout(principal: Principal, sessionHash: string, all = false) {
    await this.prisma.transaction(async (transaction) => {
      await transaction.authSession.updateMany({
        where: {
          userId: principal.id,
          revokedAt: null,
          ...(all ? {} : { tokenHash: sessionHash }),
        },
        data: { revokedAt: new Date() },
      });
      if (all) {
        await transaction.$executeRaw`
          DELETE FROM public."NextSessions" WHERE "UserId" = ${principal.id}::uuid
        `;
      } else {
        await transaction.$executeRaw`
          DELETE FROM public."NextSessions" WHERE "TokenHash" = ${sessionHash}
        `;
      }
      await this.securityLog(
        transaction,
        all ? 'LogoutAll' : 'Logout',
        undefined,
        principal,
      );
    });
    return { success: true };
  }

  async changePassword(input: ChangePasswordDto, principal: Principal) {
    await this.rateLimit(`password:${principal.id}`, 10, 300);

    await this.prisma.transaction(async (transaction) => {
      await lockUser(transaction, principal.id);
      const user = await transaction.user.findUniqueOrThrow({
        where: { id: principal.id },
      });

      if (!(await verifyPassword(input.currentPassword, user.passwordHash)).valid) {
        throw credentialsError();
      }

      await this.writePassword(transaction, user, input.newPassword, principal.id);
      await this.securityLog(transaction, 'ChangePassword', user);
    });

    return { success: true, loginRequired: true };
  }

  async setActive(userId: string, active: boolean, actor: Principal) {
    await this.prisma.transaction((transaction) =>
      this.setActiveInTransaction(transaction, userId, active, actor),
    );
    return { success: true };
  }

  async setActiveInTransaction(
    transaction: TransactionClient,
    userId: string,
    active: boolean,
    actor: Principal,
    modificationTime = new Date(),
    options: { revokeSessions?: boolean; writeSecurityLog?: boolean } = {},
  ) {
    if (actor.tenantId !== null) {
      throw new ForbiddenException();
    }

    await lockUser(transaction, userId);
    const user = await transaction.user.findFirst({
      where: { id: userId, isDeleted: false },
    });
    if (!user) {
      throw new BadRequestException('Пользователь не найден.');
    }

    await transaction.user.update({
      where: { id: userId },
      data: {
        isActive: active,
        concurrencyStamp: randomUUID(),
        lastModificationTime: modificationTime,
        lastModifierId: actor.id,
        entityVersion: { increment: 1 },
      },
    });

    if (!active && options.revokeSessions !== false) {
      await transaction.authSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.revokeOidcAuthorizations(transaction, userId);
    }

    if (options.writeSecurityLog !== false) {
      await this.securityLog(
        transaction,
        active ? 'UserUnblocked' : 'UserBlocked',
        undefined,
        actor,
        { targetId: userId },
      );
    }
    return { success: true };
  }

  async revokeOidcAuthorizations(transaction: TransactionClient, userId: string) {
    await transaction.$executeRaw`
      WITH revoked_grants AS MATERIALIZED (
        SELECT id
        FROM backend.oidc_provider_models
        WHERE model = 'Grant' AND payload ->> 'accountId' = ${userId}
      )
      DELETE FROM backend.oidc_provider_models AS provider_model
      WHERE (provider_model.model = 'Grant' AND provider_model.payload ->> 'accountId' = ${userId})
        OR provider_model.payload ->> 'grantId' IN (SELECT id FROM revoked_grants)
        OR (provider_model.model = 'Session' AND provider_model.payload ->> 'accountId' = ${userId})
    `;
  }

  async requestPasswordReset(input: RequestPasswordResetDto) {
    const userName = input.userName.trim();
    const tenantName = input.tenant?.trim() || null;
    await this.rateLimit(
      `password-reset-request:${tenantName?.toUpperCase() ?? 'host'}:${userName.toUpperCase()}`,
      5,
      900,
    );

    const message =
      'Если аккаунт найден, письмо с дальнейшими действиями будет отправлено.';
    if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) {
      throw new ConflictException('Восстановление пароля по почте не настроено.');
    }
    let appUrl: URL;
    try {
      appUrl = new URL(process.env.APP_URL ?? '');
    } catch {
      throw new ConflictException('HTTPS-адрес приложения не настроен.');
    }
    if (appUrl.protocol !== 'https:') {
      throw new ConflictException('HTTPS-адрес приложения не настроен.');
    }

    await this.prisma.transaction(async (transaction) => {
      let tenantId: string | null = null;
      if (tenantName) {
        const tenants = await transaction.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
            SELECT t."Id" AS id
            FROM public."AbpTenants" t
            LEFT JOIN public."TenantProfiles" p ON p."Id" = t."Id"
            WHERE NOT t."IsDeleted"
              AND (p."Id" IS NULL OR NOT p."IsDeleted")
              AND (
                LOWER(t."Name") = LOWER(${tenantName})
                OR t."Id"::text = ${tenantName}
                OR LOWER(p."ShortName") = LOWER(${tenantName})
              )
            LIMIT 2
          `,
        );
        if (tenants.length !== 1) return;
        tenantId = tenants[0]!.id;
      }

      const users = await transaction.$queryRaw<
        Array<{
          id: string;
          tenantId: string | null;
          userName: string;
          securityStamp: string | null;
          recoveryEmail: string | null;
        }>
      >(
        Prisma.sql`
          SELECT
            u."Id" AS id,
            u."TenantId" AS "tenantId",
            u."UserName" AS "userName",
            u."SecurityStamp" AS "securityStamp",
            COALESCE(
              (SELECT cp."Email" FROM public."CustomerUserProfiles" cp
               WHERE cp."IdentityUserId" = u."Id" AND cp."Email" IS NOT NULL
               ORDER BY cp."CreationTime" LIMIT 1),
              (SELECT ep."Email" FROM public."EmployeeProfiles" ep
               WHERE ep."IdentityUserId" = u."Id" AND ep."Email" IS NOT NULL
               ORDER BY ep."CreationTime" LIMIT 1),
              u."Email"
            ) AS "recoveryEmail"
          FROM public."AbpUsers" u
          WHERE NOT u."IsDeleted" AND u."IsActive" AND NOT u."IsExternal"
            AND u."TenantId" IS NOT DISTINCT FROM ${tenantId}::uuid
            AND (
              u."NormalizedUserName" = ${userName.toUpperCase()}
              OR u."NormalizedEmail" = ${userName.toUpperCase()}
              OR EXISTS (
                SELECT 1 FROM public."CustomerUserProfiles" cp
                WHERE cp."IdentityUserId" = u."Id"
                  AND UPPER(cp."Email") = ${userName.toUpperCase()}
              )
              OR EXISTS (
                SELECT 1 FROM public."EmployeeProfiles" ep
                WHERE ep."IdentityUserId" = u."Id"
                  AND UPPER(ep."Email") = ${userName.toUpperCase()}
              )
            )
          ORDER BY u."Id"
          LIMIT 2
          FOR UPDATE OF u
        `,
      );
      const user = users.length === 1 ? users[0] : undefined;
      if (
        !user ||
        !user.recoveryEmail ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.recoveryEmail)
      ) {
        return;
      }

      const token = randomBytes(32).toString('hex');
      const tokenHashValue = tokenHash(token);
      await transaction.$executeRaw`
        DELETE FROM public."NextRecoveryTokens"
        WHERE "UserId" = ${user.id}::uuid AND "Purpose" = 'password-reset'
      `;
      await transaction.$executeRaw`
        INSERT INTO public."NextRecoveryTokens"
          ("TokenHash", "UserId", "Purpose", "SecurityStamp", "ExpiresAt")
        VALUES (
          ${tokenHashValue}, ${user.id}::uuid, 'password-reset',
          ${user.securityStamp}, now() + interval '30 minutes'
        )
      `;

      const resetUrl = new URL('/client/reset-password', appUrl);
      resetUrl.hash = `token=${token}`;
      const payload = JSON.stringify({
        to: user.recoveryEmail,
        subject: 'Восстановление доступа — ИПС Консалтинг',
        text: `Для изменения пароля откройте ссылку в течение 30 минут: ${resetUrl.toString()}\nЕсли вы не запрашивали восстановление, проигнорируйте письмо.`,
      });
      await transaction.$executeRaw`
        INSERT INTO public."NextJobs" ("Id", "Kind", "Payload")
        VALUES (${randomUUID()}::uuid, 'email.send', ${payload}::jsonb)
      `;
    });

    return { ok: true, message };
  }

  async completePasswordReset(input: CompletePasswordResetDto) {
    await this.rateLimit(`password-reset-token:${input.token}`, 20, 900);
    const tokenHashValue = tokenHash(input.token);

    await this.prisma.transaction(async (transaction) => {
      const tokens = await transaction.$queryRaw<
        Array<{ userId: string; securityStamp: string | null }>
      >(
        Prisma.sql`
          SELECT "UserId" AS "userId", "SecurityStamp" AS "securityStamp"
          FROM public."NextRecoveryTokens"
          WHERE "TokenHash" = ${tokenHashValue}
            AND "Purpose" = 'password-reset'
            AND "ExpiresAt" > now()
          FOR UPDATE
        `,
      );
      const recovery = tokens[0];
      if (!recovery) {
        throw new BadRequestException('Ссылка недействительна или истекла.');
      }

      await lockUser(transaction, recovery.userId);
      const user = await transaction.user.findFirst({
        where: {
          id: recovery.userId,
          isActive: true,
          isDeleted: false,
          isExternal: false,
          securityStamp: recovery.securityStamp ?? undefined,
        },
      });
      if (!user || user.securityStamp !== recovery.securityStamp) {
        throw new BadRequestException('Ссылка недействительна или истекла.');
      }

      await this.writePassword(transaction, user, input.newPassword, user.id);
      await transaction.$executeRaw`
        DELETE FROM public."NextSessions" WHERE "UserId" = ${user.id}::uuid
      `;
      await transaction.$executeRaw`
        DELETE FROM public."NextRecoveryTokens" WHERE "UserId" = ${user.id}::uuid
      `;
      await this.securityLog(transaction, 'PasswordReset', user, {
        id: user.id,
        tenantId: user.tenantId,
        userName: user.userName,
      });
    });

    return { ok: true };
  }

  async resetPassword(userId: string, newPassword: string, actor: Principal) {
    await this.prisma.transaction(async (transaction) => {
      await lockUser(transaction, userId);
      const user = await transaction.user.findFirst({
        where: { id: userId, isDeleted: false },
      });
      if (!user) {
        throw new BadRequestException('Пользователь не найден.');
      }
      if (actor.tenantId !== null && actor.tenantId !== user.tenantId) {
        throw new ForbiddenException();
      }

      await this.writePassword(transaction, user, newPassword, actor.id);
      await this.securityLog(transaction, 'ResetPassword', undefined, actor, {
        targetId: userId,
      });
    });
    return { success: true };
  }

  private async writePassword(
    transaction: TransactionClient,
    user: IdentityUser,
    password: string,
    actorId: string,
  ) {
    await this.settings.validatePassword(password, user.tenantId, transaction);

    await transaction.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(password),
        securityStamp: randomUUID(),
        concurrencyStamp: randomUUID(),
        lastPasswordChangeTime: new Date(),
        lastModificationTime: new Date(),
        lastModifierId: actorId,
        entityVersion: { increment: 1 },
        shouldChangePasswordOnNextLogin: false,
      },
    });

    await transaction.authSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.revokeOidcAuthorizations(transaction, user.id);

    const profiles = await transaction.customerProfile.findMany({
      where: { identityUserId: user.id, tenantId: user.tenantId },
      select: { id: true, extraProperties: true },
    });

    for (const profile of profiles) {
      const extraProperties = JSON.parse(profile.extraProperties || '{}');
      delete extraProperties.EncryptedPassword;

      await transaction.customerProfile.update({
        where: { id: profile.id },
        data: {
          extraProperties: JSON.stringify(extraProperties),
          concurrencyStamp: randomUUID(),
          lastModificationTime: new Date(),
          lastModifierId: actorId,
        },
      });
    }
  }
}
