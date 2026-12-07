import {
  ArgumentsHost,
  BadRequestException,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  function handle(exception: unknown) {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', path: '/api/v1/activities' }),
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;
    new HttpExceptionFilter().catch(exception, host);
    return { status, body: json.mock.calls[0][0] as Record<string, unknown> };
  }

  afterEach(() => jest.restoreAllMocks());

  it('logs a Prisma exception and emits an opaque 500 response', () => {
    const logger = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const diagnostic = 'Invalid prisma.activity.findMany() invocation at C:\\server\\src\\activity.ts:12';
    const exception = new Prisma.PrismaClientKnownRequestError(diagnostic, {
      code: 'P2022',
      clientVersion: '6.19.3',
    });
    const { status, body } = handle(exception);

    expect(status).toHaveBeenCalledWith(500);
    expect(body).toEqual({
      statusCode: 500,
      message: 'Internal server error',
      error: 'Internal Server Error',
      path: '/api/v1/activities',
      timestamp: expect.any(String),
    });
    expect(logger).toHaveBeenCalledWith(
      expect.stringContaining('HTTP 500'),
      expect.stringContaining(diagnostic),
    );
  });

  it.each([
    [new InternalServerErrorException('/srv/backend/src/private.ts'), 500],
    [new ServiceUnavailableException({ message: ['PrismaClientValidationError'], error: 'SQLSTATE 42P01' }), 503],
    [new Error('Unexpected exception with a private message'), 500],
  ])('hides details from server errors while preserving status', (exception, code) => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { status, body } = handle(exception);
    expect(status).toHaveBeenCalledWith(code);
    expect(body.message).toBe('Internal server error');
    expect(body).not.toHaveProperty('stack');
    expect(body.error).toBe(code === 503 ? 'Service Unavailable' : 'Internal Server Error');
  });

  it('sanitizes internal details accidentally wrapped in a client error', () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { status, body } = handle(new BadRequestException({
      message: ['Invalid data', 'Failed inside /srv/backend/src/private.ts'],
      error: 'PrismaClientKnownRequestError',
    }));
    expect(status).toHaveBeenCalledWith(400);
    expect(body).toMatchObject({ message: 'Bad Request', error: 'Bad Request' });
  });

  it('preserves ordinary validation messages for the UI', () => {
    const logger = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const details = ['title must be a string', 'durationMinutes must be positive'];
    const { status, body } = handle(new BadRequestException(details));
    expect(status).toHaveBeenCalledWith(400);
    expect(body).toMatchObject({ message: details, error: 'Bad Request' });
    expect(logger).not.toHaveBeenCalled();
  });
});
