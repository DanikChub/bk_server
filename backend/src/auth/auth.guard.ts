import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { Principal } from './auth.types';

export const Public = () => SetMetadata('public', true);
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata('permissions', permissions);
export const AllowPasswordChange = () => SetMetadata('allowPasswordChange', true);
export type AuthRequest = Request & { principal: Principal; sessionHash: string };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', targets)) return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const match = request.headers.authorization?.match(
      /^Bearer ((?:[A-Za-z0-9_-]{43}|[a-f0-9]{64}))$/,
    );
    if (!match) throw new UnauthorizedException('Требуется вход.');
    const session = await this.auth.authenticate(match[1]!);
    request.principal = session.principal;
    request.sessionHash = session.sessionHash;
    if (
      session.principal.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>('allowPasswordChange', targets)
    ) {
      throw new ForbiddenException({
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Сначала измените пароль.',
      });
    }
    const required =
      this.reflector.getAllAndOverride<string[]>('permissions', targets) ?? [];
    if (!required.every((p) => session.principal.permissions.includes(p)))
      throw new ForbiddenException('Недостаточно прав.');
    return true;
  }
}
