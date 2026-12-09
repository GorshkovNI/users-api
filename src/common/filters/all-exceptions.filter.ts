import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { STATUS_CODES } from 'node:http';

interface ErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
}

const UNIQUE_VIOLATION = '23505';

const UNIQUE_MESSAGES: Record<string, string> = {
  users_login_unique: 'User with this login already exists',
  users_email_unique: 'User with this email already exists',
};

interface PostgresError {
  code: string;
  constraint?: string;
}

function isPostgresError(error: unknown): error is PostgresError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
  );
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const body = this.toErrorBody(exception);

    if (body.statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error('Unhandled exception', exception);
    }

    const reply = host.switchToHttp().getResponse<FastifyReply>();
    void reply.status(body.statusCode).send(body);
  }

  private toErrorBody(exception: unknown): ErrorBody {
    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }

    if (isPostgresError(exception) && exception.code === UNIQUE_VIOLATION) {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        message:
          UNIQUE_MESSAGES[exception.constraint ?? ''] ?? 'Record with such data already exists',
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Internal server error',
    };
  }

  private fromHttpException(exception: HttpException): ErrorBody {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();

    if (typeof response === 'string') {
      return { statusCode, error: STATUS_CODES[statusCode] ?? exception.name, message: response };
    }

    const payload = response as { message?: string | string[]; error?: string };

    return {
      statusCode,
      error: payload.error ?? STATUS_CODES[statusCode] ?? exception.name,
      message: payload.message ?? exception.message,
    };
  }
}
