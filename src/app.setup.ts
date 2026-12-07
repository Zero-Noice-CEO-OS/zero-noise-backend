import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

/**
 * HTTP setup shared by the server (main.ts) and the E2E tests, so tests exercise the same
 * prefix, validation, error format and response envelope as production.
 */
export function configureApp(app: NestExpressApplication): void {
  app.useBodyParser('json', { limit: '512kb' });

  // Security Headers (Helmet)
  app.use(helmet());

  // Cookie Parser
  app.use(cookieParser());

  // Global Prefix - prefix all endpoints with api/v1
  app.setGlobalPrefix('api/v1');

  // Global Pipes (Validation)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Global Filters & Interceptors
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());
}
