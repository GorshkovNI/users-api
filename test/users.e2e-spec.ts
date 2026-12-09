import request from 'supertest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createTestApp, resetState, setRole } from './app.factory';

const PASSWORD = 'Str0ngPass!';

type Pair = { access_token: string; refresh_token: string };

describe('Users (e2e)', () => {
  let app: NestFastifyApplication;

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => `Bearer ${token}`;

  const signUp = async (login: string): Promise<Pair> => {
    const response = await http()
      .post('/auth/register')
      .send({ login, email: `${login}@example.com`, password: PASSWORD, age: 25 })
      .expect(201);

    return response.body as Pair;
  };

  const signIn = async (login: string, password = PASSWORD): Promise<Pair> => {
    const response = await http().post('/auth/login').send({ login, password }).expect(200);

    return response.body as Pair;
  };

  const signUpAdmin = async (login: string): Promise<Pair> => {
    await signUp(login);
    await setRole(app, login, 'admin');

    return signIn(login);
  };

  const idOf = async (token: string, login: string): Promise<string> => {
    const response = await http()
      .get('/users')
      .query({ login })
      .set('Authorization', auth(token))
      .expect(200);

    return response.body.items[0].id as string;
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

  describe('GET /users', () => {
    it('требует авторизации', async () => {
      await http().get('/users').expect(401);
    });

    it('отдаёт список с метаданными пагинации', async () => {
      const pair = await signUp('alpha');

      const response = await http().get('/users').set('Authorization', auth(pair.access_token));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        items: expect.any(Array),
        total: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
      });
    });

    it('не отдаёт хеши паролей', async () => {
      const pair = await signUp('alpha');

      const response = await http()
        .get('/users')
        .set('Authorization', auth(pair.access_token))
        .expect(200);

      expect(JSON.stringify(response.body)).not.toContain('$argon2');
      expect(response.body.items[0]).not.toHaveProperty('password_hash');
    });

    it('режет выборку по страницам', async () => {
      const pair = await signUp('alpha');
      await signUp('beta');
      await signUp('gamma');

      const response = await http()
        .get('/users')
        .query({ page: 2, limit: 2 })
        .set('Authorization', auth(pair.access_token))
        .expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.total).toBe(3);
      expect(response.body.totalPages).toBe(2);
      expect(response.body.page).toBe(2);
    });

    it('ищет по вхождению в логин без учёта регистра', async () => {
      const pair = await signUp('alpha');
      await signUp('alphabet');
      await signUp('beta');

      const response = await http()
        .get('/users')
        .query({ login: 'ALPHA' })
        .set('Authorization', auth(pair.access_token))
        .expect(200);

      expect(response.body.total).toBe(2);
    });

    it('не ломается на спецсимволах LIKE', async () => {
      const pair = await signUp('alpha');

      const response = await http()
        .get('/users')
        .query({ login: '%' })
        .set('Authorization', auth(pair.access_token))
        .expect(200);

      expect(response.body.total).toBe(0);
    });

    it('не принимает limit за верхней границей', async () => {
      const pair = await signUp('alpha');

      await http()
        .get('/users')
        .query({ limit: 9999 })
        .set('Authorization', auth(pair.access_token))
        .expect(400);
    });

    it('не принимает неизвестные параметры', async () => {
      const pair = await signUp('alpha');

      await http()
        .get('/users')
        .query({ sort: 'role' })
        .set('Authorization', auth(pair.access_token))
        .expect(400);
    });
  });

  describe('PATCH /profile/my', () => {
    it('меняет разрешённые поля', async () => {
      const pair = await signUp('alpha');

      const response = await http()
        .patch('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .send({ age: 31, about: 'updated' })
        .expect(200);

      expect(response.body.age).toBe(31);
      expect(response.body.about).toBe('updated');
    });

    it('отвечает 409 на занятый email', async () => {
      const pair = await signUp('alpha');
      await signUp('beta');

      await http()
        .patch('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .send({ email: 'beta@example.com' })
        .expect(409);
    });

    it('не позволяет сменить роль или логин', async () => {
      const pair = await signUp('alpha');

      await http()
        .patch('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .send({ role: 'admin' })
        .expect(400);

      await http()
        .patch('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .send({ login: 'hacker' })
        .expect(400);
    });

    it('отвечает 400 на пустое тело и не трогает updated_at', async () => {
      const pair = await signUp('alpha');
      const before = await http()
        .get('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .expect(200);

      await http()
        .patch('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .send({})
        .expect(400);

      const after = await http()
        .get('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .expect(200);

      expect(after.body.updated_at).toBe(before.body.updated_at);
    });

    it('отвечает 400 на null в необязательном поле, а не 500', async () => {
      const pair = await signUp('alpha');

      for (const body of [{ email: null }, { age: null }, { about: null }, { password: null }]) {
        await http()
          .patch('/profile/my')
          .set('Authorization', auth(pair.access_token))
          .send(body)
          .expect(400);
      }

      const profile = await http()
        .get('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .expect(200);

      expect(profile.body.age).toBe(25);
    });

    it('требует текущий пароль для смены пароля', async () => {
      const pair = await signUp('alpha');

      await http()
        .patch('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .send({ password: 'An0therPass!' })
        .expect(400);
    });

    it('отвергает неверный текущий пароль и ничего не меняет', async () => {
      const pair = await signUp('alpha');

      await http()
        .patch('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .send({ password: 'An0therPass!', currentPassword: 'WrongPass!' })
        .expect(401);

      await signIn('alpha');
      await http().get('/profile/my').set('Authorization', auth(pair.access_token)).expect(200);
    });

    it('меняет пароль и отзывает все сессии', async () => {
      const pair = await signUp('alpha');
      const other = await signIn('alpha');

      await http()
        .patch('/profile/my')
        .set('Authorization', auth(pair.access_token))
        .send({ password: 'An0therPass!', currentPassword: PASSWORD })
        .expect(200);

      await http().get('/profile/my').set('Authorization', auth(pair.access_token)).expect(401);
      await http().get('/profile/my').set('Authorization', auth(other.access_token)).expect(401);

      await http().post('/auth/login').send({ login: 'alpha', password: PASSWORD }).expect(401);
      await signIn('alpha', 'An0therPass!');
    });

    it('требует авторизации', async () => {
      await http().patch('/profile/my').send({ age: 30 }).expect(401);
    });
  });

  describe('DELETE /profile/my', () => {
    it('мягко удаляет аккаунт и отзывает сессии', async () => {
      const pair = await signUp('alpha');

      await http().delete('/profile/my').set('Authorization', auth(pair.access_token)).expect(204);

      await http().get('/profile/my').set('Authorization', auth(pair.access_token)).expect(401);
      await http().post('/auth/login').send({ login: 'alpha', password: PASSWORD }).expect(401);
    });

    it('убирает удалённого из списка и освобождает логин', async () => {
      const victim = await signUp('alpha');
      const observer = await signUp('beta');

      await http()
        .delete('/profile/my')
        .set('Authorization', auth(victim.access_token))
        .expect(204);

      const list = await http()
        .get('/users')
        .query({ login: 'alpha' })
        .set('Authorization', auth(observer.access_token))
        .expect(200);

      expect(list.body.total).toBe(0);

      await signUp('alpha');
    });
  });

  describe('Админские маршруты', () => {
    it('отвечают 403 обычному пользователю', async () => {
      const user = await signUp('alpha');
      const victimId = await idOf(user.access_token, 'alpha');

      await http()
        .patch(`/users/${victimId}`)
        .set('Authorization', auth(user.access_token))
        .send({ age: 40 })
        .expect(403);

      await http()
        .delete(`/users/${victimId}`)
        .set('Authorization', auth(user.access_token))
        .expect(403);
    });

    it('позволяют админу править чужой профиль', async () => {
      const admin = await signUpAdmin('root');
      await signUp('alpha');
      const victimId = await idOf(admin.access_token, 'alpha');

      const response = await http()
        .patch(`/users/${victimId}`)
        .set('Authorization', auth(admin.access_token))
        .send({ age: 40, about: 'edited by admin' })
        .expect(200);

      expect(response.body.age).toBe(40);
      expect(response.body.about).toBe('edited by admin');
    });

    it('отвечают 400 на пустое тело', async () => {
      const admin = await signUpAdmin('root');
      await signUp('alpha');
      const victimId = await idOf(admin.access_token, 'alpha');

      await http()
        .patch(`/users/${victimId}`)
        .set('Authorization', auth(admin.access_token))
        .send({})
        .expect(400);
    });

    it('отвечают 400 на null в необязательном поле', async () => {
      const admin = await signUpAdmin('root');
      await signUp('alpha');
      const victimId = await idOf(admin.access_token, 'alpha');

      for (const body of [{ email: null }, { age: null }, { about: null }, { role: null }]) {
        await http()
          .patch(`/users/${victimId}`)
          .set('Authorization', auth(admin.access_token))
          .send(body)
          .expect(400);
      }
    });

    it('позволяют админу удалить пользователя', async () => {
      const admin = await signUpAdmin('root');
      const victim = await signUp('alpha');
      const victimId = await idOf(admin.access_token, 'alpha');

      await http()
        .delete(`/users/${victimId}`)
        .set('Authorization', auth(admin.access_token))
        .expect(204);

      await http().get('/profile/my').set('Authorization', auth(victim.access_token)).expect(401);
    });

    it('отзывают сессии при смене роли', async () => {
      const admin = await signUpAdmin('root');
      const user = await signUp('alpha');
      const userId = await idOf(admin.access_token, 'alpha');

      await http()
        .patch(`/users/${userId}`)
        .set('Authorization', auth(admin.access_token))
        .send({ role: 'admin' })
        .expect(200);

      await http().get('/profile/my').set('Authorization', auth(user.access_token)).expect(401);

      const promoted = await signIn('alpha');

      await http()
        .patch(`/users/${userId}`)
        .set('Authorization', auth(promoted.access_token))
        .send({ age: 41 })
        .expect(200);
    });

    it('отвечают 400 на некорректный идентификатор', async () => {
      const admin = await signUpAdmin('root');

      await http()
        .delete('/users/not-a-uuid')
        .set('Authorization', auth(admin.access_token))
        .expect(400);
    });

    it('отвечают 404 на несуществующего пользователя', async () => {
      const admin = await signUpAdmin('root');

      await http()
        .delete('/users/00000000-0000-0000-0000-000000000000')
        .set('Authorization', auth(admin.access_token))
        .expect(404);
    });
  });
});
