import request from 'supertest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createTestApp, resetState } from './app.factory';

const USER = {
  login: 'vasya',
  email: 'vasya@example.com',
  password: 'Str0ngPass!',
  age: 25,
  about: 'e2e',
};

describe('Auth (e2e)', () => {
  let app: NestFastifyApplication;

  const http = () => request(app.getHttpServer());
  const register = (body: Record<string, unknown> = USER) =>
    http().post('/auth/register').send(body);
  const login = (name = USER.login, password = USER.password) =>
    http().post('/auth/login').send({ login: name, password });

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  describe('POST /auth/register', () => {
    it('создаёт пользователя и выдаёт пару токенов', async () => {
      const response = await register().expect(201);

      expect(response.body).toEqual({
        access_token: expect.any(String),
        refresh_token: expect.any(String),
      });
    });

    it('не возвращает пароль и его хеш', async () => {
      const response = await register().expect(201);

      expect(JSON.stringify(response.body)).not.toContain(USER.password);
      expect(response.body).not.toHaveProperty('password_hash');
    });

    it('принимает регистрацию без необязательного about', async () => {
      const { about: _about, ...withoutAbout } = USER;

      await register(withoutAbout).expect(201);
    });

    it('отвечает 409 на занятый логин', async () => {
      await register().expect(201);

      const response = await register({ ...USER, email: 'other@example.com' }).expect(409);

      expect(response.body.statusCode).toBe(409);
      expect(response.body.error).toBe('Conflict');
    });

    it('отвечает 409 на занятый email', async () => {
      await register().expect(201);

      await register({ ...USER, login: 'another' }).expect(409);
    });

    it('считает email без учёта регистра и пробелов по краям', async () => {
      await register({ ...USER, email: '  Vasya@Example.COM ' }).expect(201);

      await register({ ...USER, login: 'another' }).expect(409);
    });

    it('хранит email в нижнем регистре', async () => {
      const { body } = await register({ ...USER, email: 'Vasya@Example.COM' }).expect(201);

      const profile = await http()
        .get('/profile/my')
        .set('Authorization', `Bearer ${body.access_token}`)
        .expect(200);

      expect(profile.body.email).toBe('vasya@example.com');
    });

    it('не меняет регистр пароля', async () => {
      await register({ ...USER, password: 'MiXeD-Case-Pass' }).expect(201);

      await login(USER.login, 'mixed-case-pass').expect(401);
      await login(USER.login, 'MiXeD-Case-Pass').expect(200);
    });

    it('отвечает 400 и перечисляет все нарушения', async () => {
      const response = await register({
        login: 'a',
        email: 'not-an-email',
        password: '1',
        age: 5,
      }).expect(400);

      expect(response.body.message).toEqual(expect.arrayContaining([expect.any(String)]));
      expect(response.body.message.length).toBeGreaterThan(1);
    });

    it('не позволяет назначить себе роль при регистрации', async () => {
      const response = await register({ ...USER, role: 'admin' }).expect(400);

      expect(response.body.message).toContain('property role should not exist');
    });

    it('отвечает 400 на null в необязательном about', async () => {
      await register({ ...USER, about: null }).expect(400);
    });

    it('отвечает 400 на возраст вне допустимого диапазона', async () => {
      await register({ ...USER, age: 13 }).expect(400);
      await register({ ...USER, age: 121 }).expect(400);
    });
  });

  describe('POST /auth/login', () => {
    it('выдаёт пару токенов по верным данным', async () => {
      await register().expect(201);

      const response = await login().expect(200);

      expect(response.body).toEqual({
        access_token: expect.any(String),
        refresh_token: expect.any(String),
      });
    });

    it('не различает неверный пароль и несуществующий логин', async () => {
      await register().expect(201);

      const wrongPassword = await login(USER.login, 'WrongPass!').expect(401);
      const noSuchUser = await login('nobody', USER.password).expect(401);

      expect(wrongPassword.body).toEqual(noSuchUser.body);
    });

    it('выдаёт независимые сессии на каждый вход', async () => {
      await register().expect(201);

      const first = await login().expect(200);
      const second = await login().expect(200);

      expect(first.body.refresh_token).not.toBe(second.body.refresh_token);
    });
  });

  describe('Защита маршрутов', () => {
    it('отвечает 401 без заголовка Authorization', async () => {
      await http().get('/profile/my').expect(401);
    });

    it('отвечает 401 на мусор вместо токена', async () => {
      await http().get('/profile/my').set('Authorization', 'Bearer not.a.token').expect(401);
    });

    it('отвечает 401 на чужую схему авторизации', async () => {
      await http().get('/profile/my').set('Authorization', 'Basic dXNlcjpwYXNz').expect(401);
    });

    it('не принимает refresh-токен вместо access: секреты разные', async () => {
      const { body } = await register().expect(201);

      await http()
        .get('/profile/my')
        .set('Authorization', `Bearer ${body.refresh_token}`)
        .expect(401);
    });

    it('пропускает с валидным access-токеном', async () => {
      const { body } = await register().expect(201);

      const response = await http()
        .get('/profile/my')
        .set('Authorization', `Bearer ${body.access_token}`)
        .expect(200);

      expect(response.body.login).toBe(USER.login);
      expect(response.body.role).toBe('user');
      expect(response.body).not.toHaveProperty('password_hash');
      expect(response.body).not.toHaveProperty('deleted_at');
    });

    it('оставляет публичными только регистрацию и вход', async () => {
      await http()
        .post('/auth/login')
        .send({ login: 'nobody', password: 'Str0ngPass!' })
        .expect(401);
      await http().get('/users').expect(401);
    });
  });
});
