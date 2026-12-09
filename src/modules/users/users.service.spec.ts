import type { UserRow } from '../../database/database.types';
import type { SessionsService } from '../sessions/sessions.service';
import type { PasswordHasher } from './password.hasher';
import type { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

const user = {
  id: 'user-1',
  login: 'vasya',
  email: 'vasya@example.com',
  password_hash: 'hash',
  age: 25,
  about: '',
  role: 'admin',
  created_at: new Date(),
  updated_at: new Date(),
  deleted_at: null,
} as UserRow;

// AuthService.startSession is race-safe only if the user row changes before sessions are revoked.
describe('UsersService: изменение пользователя раньше отзыва сессий', () => {
  const calls: string[] = [];
  const users = {
    findById: jest.fn(async () => user),
    update: jest.fn(async () => {
      calls.push('user');
      return user;
    }),
    softDelete: jest.fn(async () => {
      calls.push('user');
      return true;
    }),
  };
  const sessions = {
    revokeAllForUsers: jest.fn(async () => {
      calls.push('revoke');
    }),
  };
  const hasher = { verify: jest.fn(async () => true), hash: jest.fn(async () => 'new-hash') };
  const service = new UsersService(
    users as unknown as UsersRepository,
    sessions as unknown as SessionsService,
    hasher as unknown as PasswordHasher,
  );

  beforeEach(() => {
    calls.length = 0;
  });

  it('смена роли', async () => {
    await service.updateUser(user.id, { role: 'user' });

    expect(calls).toEqual(['user', 'revoke']);
  });

  it('смена пароля', async () => {
    await service.updateProfile(user.id, { password: 'N3wStr0ngPass!', currentPassword: 'old' });

    expect(calls).toEqual(['user', 'revoke']);
  });

  it('удаление своего аккаунта', async () => {
    await service.deleteProfile(user.id);

    expect(calls).toEqual(['user', 'revoke']);
  });

  it('удаление админом', async () => {
    await service.deleteUser(user.id);

    expect(calls).toEqual(['user', 'revoke']);
  });
});
