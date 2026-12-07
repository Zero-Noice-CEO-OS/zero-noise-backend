import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';

const internalDetails = [
  /\b(?:PrismaClient\w*|SQLSTATE|P\d{4})\b/i,
  /invalid\s+[`'"]?[^\r\n]{0,200}invocation\b/i,
  /\b(?:database error|database server|connection pool|foreign key constraint|unique constraint|duplicate key value)\b/i,
  /\b(?:(?:relation|column|table)\s+[^\r\n]+ does not exist|permission denied for (?:relation|table|schema)|postgres(?:ql)?:\/\/)/i,
  /(?:^|\r?\n)\s*at (?:async )?\S+/,
  /(?:^|[\s('"`=])(?:file:\/{2}|[a-z]:[\\/]|\\\\|\/(?!\/)[\w.-]+\/)/i,
];

function containsInternalDetails(value: string | string[]): boolean {
  return (Array.isArray(value) ? value : [value]).some((entry) =>
    internalDetails.some((pattern) => pattern.test(entry)),
  );
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const label = STATUS_CODES[status] ?? 'Request failed';
    let message: string | string[] = label;
    let error = label;
    let logException = status >= HttpStatus.INTERNAL_SERVER_ERROR;

    if (logException) {
      message = 'Internal server error';
    } else if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const details = typeof body === 'string' ? { message: body } : (body ?? {});
      const candidate = 'message' in details ? details.message : undefined;
      const title = 'error' in details ? details.error : undefined;
      const safeMessage =
        typeof candidate === 'string' ||
        (Array.isArray(candidate) &&
          candidate.every((value) => typeof value === 'string'))
          ? candidate
          : label;
      const safeTitle = typeof title === 'string' ? title : label;

      logException =
        containsInternalDetails(safeMessage) ||
        containsInternalDetails(safeTitle);
      if (!logException) {
        message = safeMessage;
        error = safeTitle;
      }
    }

    if (logException) {
      this.logger.error(
        `${request.method} failed with HTTP ${status}`,
        exception instanceof Error && exception.stack
          ? exception.stack
          : exception,
      );
    }

    response.status(status).json({
      statusCode: status,
      message,
      error,
      path: request.path,
      timestamp: new Date().toISOString(),
    });
  }
}
