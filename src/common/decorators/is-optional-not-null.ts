import { ValidateIf } from 'class-validator';

export const IsOptionalNotNull = () =>
  ValidateIf((_object: unknown, value: unknown) => value !== undefined);
