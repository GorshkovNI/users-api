import request from 'supertest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createTestApp, resetState } from './app.factory';

const USER = {
  login: 'rotator',
  email: 'rotator@example.com',
  password: 'Str0ngPass!',
  age: 25,
};

type Pair = { access_token: string; refresh_token: string };

describe('Sessions (e2e)', () => {
  let app: NestFastifyApplication;

  const http = () => request(app.getHttpServer());
  const refresh = (token: string) => http().post('/auth/refresh').send({ refresh_token: token });
  const profile = (token: string) =>
    http().get('/profile/my').set('Authorization', `Bearer ${token}`);
  const logout = (token: string) =>
    http().post('/auth/logout').set('Authorization', `Bearer ${token}`);

  const signUp = async (): Promise<Pair> => {
    const response = await http().post('/auth/register').send(USER).expect(201);

    return response.body as Pair;
  };

  const signIn = async (): Promise<Pair> => {
    const response = await http()
      .post('/auth/login')
      .send({ login: USER.login, password: USER.password })
      .expect(200);

    return response.body as Pair;
  };

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  describe('POST /auth/refresh', () => {
    it('выдаёт новую пару, обе половины отличаются от прежних', async () => {
      const first = await signUp();

      const response = await refresh(first.refresh_token).expect(200);
      const second = response.body as Pair;

      expect(second.refresh_token).not.toBe(first.refresh_token);
      expect(second.access_token).not.toBe(first.access_token);
    });

    it('новый access-токен работает', async () => {
      const first = await signUp();

      const response = await refresh(first.refresh_token).expect(200);

      await profile((response.body as Pair).access_token).expect(200);
    });

    it('отзывает старый refresh сразу после обмена', async () => {
      const first = await signUp();

      await refresh(first.refresh_token).expect(200);
      await refresh(first.refresh_token).expect(401);
    });

    it('при повторном использовании убивает всю сессию', async () => {
      const first = await signUp();
      const second = (await refresh(first.refresh_token).expect(200)).body as Pair;

      await refresh(first.refresh_token).expect(401);

      await refresh(second.refresh_token).expect(401);
      await profile(second.access_token).expect(401);
    });

    it('не трогает другие сессии того же пользователя', async () => {
      const phone = await signUp();
      const laptop = await signIn();

      await refresh(phone.refresh_token).expect(200);
      await refresh(phone.refresh_token).expect(401);

      await profile(laptop.access_token).expect(200);
      await refresh(laptop.refresh_token).expect(200);
    });

    it('отвечает 401 на подделанный refresh', async () => {
      await signUp();

      await refresh('not.a.token').expect(401);
    });

    it('отвечает 401 на access-токен вместо refresh', async () => {
      const pair = await signUp();

      await refresh(pair.access_token).expect(401);
    });

    it('отвечает 400 на пустое тело', async () => {
      await http().post('/auth/refresh').send({}).expect(400);
    });

    it('отвечает одинаково на все причины отказа', async () => {
      const first = await signUp();

      await refresh(first.refresh_token).expect(200);

      const reused = await refresh(first.refresh_token).expect(401);
      const garbage = await refresh('not.a.token').expect(401);

      expect(reused.body).toEqual(garbage.body);
    });
  });

  describe('POST /auth/logout', () => {
    it('отвечает 204 и гасит access-токен раньше его срока', async () => {
      const pair = await signUp();

      await profile(pair.access_token).expect(200);
      await logout(pair.access_token).expect(204);
      await profile(pair.access_token).expect(401);
    });

    it('гасит refresh той же сессии', async () => {
      const pair = await signUp();

      await logout(pair.access_token).expect(204);
      await refresh(pair.refresh_token).expect(401);
    });

    it('не затрагивает другие устройства', async () => {
      const phone = await signUp();
      const laptop = await signIn();

      await logout(phone.access_token).expect(204);

      await profile(phone.access_token).expect(401);
      await profile(laptop.access_token).expect(200);
    });

    it('требует авторизации', async () => {
      await http().post('/auth/logout').expect(401);
    });
  });
});
