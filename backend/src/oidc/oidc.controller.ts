import { Body, Controller, Get, HttpException, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AuthService } from '../auth/auth.service';
import { LoginDto } from '../auth/auth.dto';
import { Public } from '../auth/auth.guard';
import { OidcService } from './oidc.service';

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character]!;
  });
}

function interactionError(error: unknown) {
  if (!(error instanceof HttpException)) {
    return { message: 'Проверьте логин и пароль.', twoFactor: false };
  }
  const body = error.getResponse();
  if (typeof body !== 'object' || body === null) {
    return { message: 'Проверьте логин и пароль.', twoFactor: false };
  }
  const value = body as { code?: unknown; message?: unknown };
  if (value.code === 'TWO_FACTOR_REQUIRED') {
    return {
      message:
        typeof value.message === 'string' ? value.message : 'Введите код подтверждения.',
      twoFactor: true,
    };
  }
  return {
    message:
      value.code === 'CONFIRMATION_REQUIRED' && typeof value.message === 'string'
        ? value.message
        : 'Проверьте логин и пароль.',
    twoFactor: false,
  };
}

@Public()
@Controller('oidc/interaction')
export class OidcController {
  constructor(
    private readonly oidc: OidcService,
    private readonly auth: AuthService,
  ) {}

  @Get(':uid')
  async show(@Req() request: Request, @Res() response: Response) {
    const provider = this.oidc.provider;
    if (!provider) return response.sendStatus(404);
    const interaction = await provider.interactionDetails(request, response);
    const prompt = interaction.prompt.name;
    const clientId = escapeHtml(String(interaction.params.client_id ?? ''));
    if (prompt === 'consent') {
      const content = `<h1>Подтверждение доступа</h1><p>Приложение <strong>${clientId}</strong> запрашивает доступ.</p><form method="post"><button name="approve" value="yes">Разрешить</button><button class="secondary" name="approve" value="no">Отказать</button></form>`;
      this.sendInteractionPage(response, content);
      return;
    }
    this.sendLoginPage(response);
  }

  private sendLoginPage(
    response: Response,
    options: {
      message?: string;
      twoFactor?: boolean;
      userName?: string;
      tenantId?: string;
      status?: number;
    } = {},
  ) {
    const root = this.oidc.publicWebRoot?.origin ?? '';
    const logo = escapeHtml(`${root}/design/client/52de5.png`);
    const backdrop = escapeHtml(`${root}/design/client/57372.png`);
    const backdropBase = escapeHtml(`${root}/design/client/3822f.png`);
    const message = options.message
      ? `<p class="error" role="alert">${escapeHtml(options.message)}</p>`
      : '';
    const twoFactor = options.twoFactor
      ? `<label class="field-label" for="authenticatorCode">Код подтверждения</label><input class="field" id="authenticatorCode" name="authenticatorCode" autocomplete="one-time-code" inputmode="text" maxlength="11" required>`
      : '';
    const tenant = options.tenantId
      ? `<details><summary>Другая организация</summary><label class="field-label" for="tenantId">ID организации</label><input class="field" id="tenantId" name="tenantId" value="${escapeHtml(options.tenantId)}" inputmode="text"></details>`
      : `<details><summary>Вход для организации</summary><label class="field-label" for="tenantId">ID организации</label><input class="field" id="tenantId" name="tenantId" inputmode="text"></details>`;
    const content = `<div class="brand"><img src="${logo}" width="30" height="30" alt=""><h1>ИПС Консалтинг</h1></div>${message}<form method="post"><label class="sr-only" for="userName">Логин</label><input class="field" id="userName" name="userName" placeholder="Логин" autocomplete="username" required maxlength="256" value="${escapeHtml(options.userName ?? '')}"><label class="sr-only" for="password">Пароль</label><input class="field" id="password" name="password" type="password" placeholder="Пароль" autocomplete="current-password" required maxlength="1024">${twoFactor}${tenant}<button type="submit">Войти</button></form><p class="hint">Вход в систему доступен только авторизованным пользователям. Для регистрации свяжитесь с нами по телефону <a href="tel:88005505690">8 800 550 5690</a></p>`;
    this.sendInteractionPage(response, content, backdrop, backdropBase, options.status);
  }

  private sendInteractionPage(
    response: Response,
    content: string,
    backdrop = '',
    backdropBase = '',
    status = 200,
  ) {
    const assetOrigin = this.oidc.publicWebRoot?.origin ?? "'none'";
    response
      .status(status)
      .type('html')
      .set({
        'Cache-Control': 'no-store',
        'Content-Security-Policy': `default-src 'none'; img-src ${assetOrigin}; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      })
      .send(
        `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Вход — ИПС Консалтинг</title><style>
*{box-sizing:border-box}html,body{width:100%;min-height:100%;margin:0}body{min-height:100vh;display:flex;align-items:center;justify-content:center;background-color:#dbedf0;background-image:url("${backdrop}"),url("${backdropBase}");background-position:center;background-size:cover;background-repeat:no-repeat;font-family:"Open Sans",Arial,sans-serif;color:#253340}main{width:min(376px,calc(100vw - 40px));margin-top:10px;margin-left:-30px}h1{margin:0;color:#253340;font-size:20px;line-height:24px;font-weight:600}.brand{display:flex;align-items:center;gap:14px;margin:0 0 24px 19px}.brand img{display:block;width:30px;height:30px}.field-label,.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.field{display:block;width:100%;height:59px;margin:0 0 27px;padding:0 19px;border:0;border-radius:8px;background:#fff;color:#253340;font:600 14px/20px "Open Sans",Arial,sans-serif}.field::placeholder{color:#a7b1c2;opacity:1}button{display:block;width:100%;height:59px;border:0;border-radius:8px;background:#1ab394;color:#fff;font:600 16px/20px "Open Sans",Arial,sans-serif;cursor:pointer}button:focus-visible,.field:focus-visible{outline:2px solid #253340;outline-offset:2px}button.secondary{margin-top:12px;background:#a7b1c2}.hint{margin:10px 5px 0;color:#828282;font-size:10px;line-height:14px}.hint a{color:inherit}.error{margin:0 5px 12px;color:#a94442;font-size:12px;line-height:16px}details{margin-top:10px;color:#828282;font-size:11px}summary{cursor:pointer}details .field{margin-top:8px}form+ .hint{margin-top:10px}@media(max-width:600px){main{margin-left:0}.brand{margin-left:4px}.hint{font-size:11px;line-height:15px}}
</style></head><body><main>${content}</main></body></html>`,
      );
  }

  @Post(':uid')
  async submit(
    @Req() request: Request,
    @Res() response: Response,
    @Body() input: Record<string, string>,
  ) {
    const provider = this.oidc.provider;
    if (!provider) return response.sendStatus(404);
    const interaction = await provider.interactionDetails(request, response);

    let accountId = interaction.session?.accountId;
    if (!accountId || interaction.prompt.name === 'login') {
      const login = plainToInstance(LoginDto, input);
      if ((await validate(login)).length) {
        this.sendLoginPage(response, {
          message: 'Проверьте введённые данные.',
          userName: input.userName,
          tenantId: input.tenantId,
          status: 400,
        });
        return;
      }
      try {
        const result = await this.auth.login(login, request.ip ?? 'unknown');
        const authenticated = await this.auth.authenticate(result.token);
        await this.auth.logout(authenticated.principal, authenticated.sessionHash);
        accountId = authenticated.principal.mustChangePassword
          ? undefined
          : authenticated.principal.id;
      } catch (error) {
        const detail = interactionError(error);
        this.sendLoginPage(response, {
          message: detail.message,
          twoFactor: detail.twoFactor,
          userName: input.userName,
          tenantId: input.tenantId,
          status: error instanceof HttpException ? error.getStatus() : 401,
        });
        return;
      }
    }
    if (!accountId) return response.sendStatus(403);
    if (interaction.prompt.name === 'consent' && input.approve !== 'yes') {
      return response.status(403).type('text').send('Доступ не подтверждён.');
    }

    const existingGrant = interaction.grantId
      ? await provider.Grant.find(interaction.grantId)
      : undefined;
    const grant =
      existingGrant ||
      new provider.Grant({
        clientId: String(interaction.params.client_id ?? ''),
        accountId,
      });
    const scope = interaction.params.scope;
    if (typeof scope === 'string') grant.addOIDCScope(scope);
    const claims = interaction.params.claims;
    if (claims && typeof claims === 'object') {
      const requested = claims as Record<string, unknown>;
      const names = new Set<string>();
      for (const use of ['id_token', 'userinfo']) {
        const group = requested[use];
        if (group && typeof group === 'object') {
          for (const name of Object.keys(group)) names.add(name);
        }
      }
      if (names.size) grant.addOIDCClaims(names);
    }
    const missingResourceScopes = (
      interaction.prompt as { details?: Record<string, unknown> }
    ).details?.missingResourceScopes;
    if (
      missingResourceScopes &&
      typeof missingResourceScopes === 'object' &&
      !Array.isArray(missingResourceScopes)
    ) {
      for (const [resource, scopes] of Object.entries(missingResourceScopes)) {
        if (Array.isArray(scopes) && scopes.every((scope) => typeof scope === 'string')) {
          grant.addResourceScope(resource, scopes);
        }
      }
    }
    const grantId = await grant.save();
    await provider.interactionFinished(
      request,
      response,
      { login: { accountId }, consent: { grantId } },
      { mergeWithLastSubmission: true },
    );
  }
}
