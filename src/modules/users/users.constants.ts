export const USER_LIMITS = {
  loginMin: 3,
  loginMax: 50,
  passwordMin: 8,
  passwordMax: 72,
  ageMin: 14,
  ageMax: 120,
  aboutMax: 1000,
} as const;

export const PAGINATION = {
  defaultPage: 1,
  defaultLimit: 20,
  maxLimit: 100,
} as const;

export const USER_ERRORS = {
  notFound: 'User not found',
  wrongCurrentPassword: 'Current password is wrong',
} as const;
