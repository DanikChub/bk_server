import 'reflect-metadata';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  ValidationPipe,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { configuration } from './config';
import { DatabaseService } from './database/database.service';
import { OidcService } from './oidc/oidc.service';

@Catch()
class ApiErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const uploadErrorCode = (error as { code?: string } | null)?.code;
    if (uploadErrorCode?.startsWith('LIMIT_')) {
      const tooLarge = ['LIMIT_FILE_SIZE', 'LIMIT_FIELD_VALUE'].includes(uploadErrorCode);
      response.status(tooLarge ? 413 : 400).json({
        statusCode: tooLarge ? 413 : 400,
        message: tooLarge
          ? 'Размер вложений превышает допустимый лимит.'
          : 'Некорректный набор файлов.',
      });
      return;
    }
    if (error instanceof HttpException) {
      const payload = error.getResponse();
      response
        .status(error.getStatus())
        .json(
          typeof payload === 'string'
            ? { statusCode: error.getStatus(), message: payload }
            : payload,
        );
    } else {
      // Never return SQL, stack traces, connection strings or request passwords.
      console.error(
        'API request failed:',
        (error as { code?: string })?.code ?? 'internal',
      );
      response.status(500).json({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Внутренняя ошибка сервера.',
      });
    }
  }
}

export async function createApp(logger: false | undefined = undefined) {
  const config = configuration();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
    bodyParser: false,
  });
  if (config.trustedProxies.length) {
    app.set('trust proxy', config.trustedProxies);
  }
  app.use(helmet());
  app.use((_request: unknown, response: Response, next: () => void) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  const oidc = app.get(OidcService).middleware();
  if (oidc) app.use(oidc);
  app.useBodyParser('urlencoded', { limit: '16kb', extended: false });
  app.useBodyParser('json', { limit: '32kb' });
  app.enableCors({
    origin: config.origins,
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: false,
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    }),
  );
  app.useGlobalFilters(new ApiErrors());
  try {
    await app.get(DatabaseService).assertReady();
  } catch (error) {
    await app.close();
    throw error;
  }
  app.enableShutdownHooks();
  return app;
}
