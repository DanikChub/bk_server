import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataClient, PrismaService } from '../database/prisma.service';

const defaults: Record<string, string> = {
  // ServerWebModule.OnPostApplicationInitializationAsync overrides these four values.
  'Abp.Identity.Password.RequiredLength': '1',
  'Abp.Identity.Password.RequireNonAlphanumeric': 'False',
  'Abp.Identity.Password.RequireDigit': 'False',
  'Abp.Identity.Password.RequireUppercase': 'False',
  'Abp.Identity.Password.RequireLowercase': 'True',
  'Abp.Identity.Password.RequiredUniqueChars': '1',
  'Abp.Identity.Password.ForceUsersToPeriodicallyChangePassword': 'False',
  'Abp.Identity.Password.PasswordChangePeriodDays': '0',
  'Abp.Identity.Lockout.AllowedForNewUsers': 'True',
  'Abp.Identity.Lockout.MaxFailedAccessAttempts': '5',
  'Abp.Identity.Lockout.LockoutDuration': '300',
  'Abp.Identity.SignIn.RequireConfirmedEmail': 'False',
  'Abp.Identity.SignIn.RequireConfirmedPhoneNumber': 'False',
};

@Injectable()
export class IdentitySettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async load(tenantId: string | null, client: DataClient = this.prisma) {
    const rows = await client.setting.findMany({
      where: {
        name: { in: Object.keys(defaults) },
        OR: [
          { providerName: 'G', providerKey: null },
          ...(tenantId ? [{ providerName: 'T', providerKey: tenantId }] : []),
        ],
      },
      orderBy: { providerName: 'asc' },
    });
    const values = { ...defaults };
    for (const setting of rows) {
      values[setting.name] = setting.value;
    }
    const boolean = (suffix: string) => {
      const value = values['Abp.Identity.' + suffix]?.toLowerCase();
      if (value !== 'true' && value !== 'false')
        throw new ServiceUnavailableException('Некорректная настройка Identity.');
      return value === 'true';
    };
    const number = (suffix: string, max: number, min = 1) => {
      const value = Number(values['Abp.Identity.' + suffix]);
      if (!Number.isInteger(value) || value < min || value > max)
        throw new ServiceUnavailableException('Некорректная настройка Identity.');
      return value;
    };
    return {
      requiredLength: number('Password.RequiredLength', 1024),
      requireNonAlphanumeric: boolean('Password.RequireNonAlphanumeric'),
      requireDigit: boolean('Password.RequireDigit'),
      requireUppercase: boolean('Password.RequireUppercase'),
      requireLowercase: boolean('Password.RequireLowercase'),
      uniqueChars: number('Password.RequiredUniqueChars', 1024),
      forcePeriodicPasswordChange: boolean(
        'Password.ForceUsersToPeriodicallyChangePassword',
      ),
      passwordChangePeriodDays: number('Password.PasswordChangePeriodDays', 36500, 0),
      // AbpIdentityDomainModule sets this IdentityOptions value; it is not an ABP setting.
      requireUniqueEmail: true,
      lockoutNewUsers: boolean('Lockout.AllowedForNewUsers'),
      lockoutAttempts: number('Lockout.MaxFailedAccessAttempts', 1000),
      lockoutSeconds: number('Lockout.LockoutDuration', 604800),
      confirmedEmail: boolean('SignIn.RequireConfirmedEmail'),
      confirmedPhone: boolean('SignIn.RequireConfirmedPhoneNumber'),
    };
  }

  async validatePassword(password: string, tenantId: string | null, client?: DataClient) {
    const policy = await this.load(tenantId, client);
    if (
      password.length < policy.requiredLength ||
      new Set(password.split('')).size < policy.uniqueChars ||
      (policy.requireDigit && !/[0-9]/.test(password)) ||
      (policy.requireUppercase && !/[A-Z]/.test(password)) ||
      (policy.requireLowercase && !/[a-z]/.test(password)) ||
      (policy.requireNonAlphanumeric && !/[^a-zA-Z0-9]/.test(password))
    ) {
      throw new BadRequestException({
        code: 'PASSWORD_POLICY',
        message: 'Пароль не соответствует действующим настройкам Identity.',
      });
    }
  }
}
