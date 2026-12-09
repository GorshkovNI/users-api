import {
  ArgumentsHost,
  BadRequestException,
  NotFoundException,
  HttpException,
} from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';

interface SentBody {
  statusCode: number;
  error: string;
  message: string | string[];
}

function makeHost(): { host: ArgumentsHost; sent: () => SentBody; status: () => number } {
  let body: SentBody | undefined;
  let code = 0;
  const reply = {
    status(value: number) {
      code = value;
      return this;
    },
    send(payload: SentBody) {
      body = payload;
      return this;
    },
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => reply }),
  } as unknown as ArgumentsHost;

  return {
    host,
    sent: () => {
      if (!body) throw new Error('ответ не отправлен');
      return body;
    },
    status: () => code,
  };
}

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();

  it('отдаёт HttpException в едином формате', () => {
    const ctx = makeHost();
    filter.catch(new NotFoundException('User not found'), ctx.host);

    expect(ctx.status()).toBe(404);
    expect(ctx.sent()).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'User not found',
    });
  });

  it('сохраняет массив сообщений валидации', () => {
    const ctx = makeHost();
    filter.catch(new BadRequestException(['login is too short', 'age is required']), ctx.host);

    expect(ctx.status()).toBe(400);
    expect(ctx.sent().message).toEqual(['login is too short', 'age is required']);
  });

  it('превращает нарушение уникальности email в 409', () => {
    const ctx = makeHost();
    filter.catch({ code: '23505', constraint: 'users_email_unique' }, ctx.host);

    expect(ctx.status()).toBe(409);
    expect(ctx.sent()).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: 'User with this email already exists',
    });
  });

  it('превращает нарушение уникальности логина в 409', () => {
    const ctx = makeHost();
    filter.catch({ code: '23505', constraint: 'users_login_unique' }, ctx.host);

    expect(ctx.status()).toBe(409);
    expect(ctx.sent().message).toBe('User with this login already exists');
  });

  it('не раскрывает детали неизвестной ошибки', () => {
    const ctx = makeHost();
    filter.catch(new Error('connect ECONNREFUSED 10.0.0.1:5432'), ctx.host);

    expect(ctx.status()).toBe(500);
    expect(ctx.sent().message).toBe('Internal server error');
  });

  it('берёт название ошибки из кода статуса, а не из имени класса', () => {
    const ctx = makeHost();
    filter.catch(new HttpException({ message: 'Body is not valid JSON' }, 400), ctx.host);
    expect(ctx.sent().error).toBe('Bad Request');
  });
});
