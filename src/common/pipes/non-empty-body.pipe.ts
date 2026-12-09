import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

@Injectable()
export class NonEmptyBodyPipe implements PipeTransform {
  transform<T extends object>(value: T): T {
    if (Object.values(value).every((field) => field === undefined)) {
      throw new BadRequestException('Request body must contain at least one field to update');
    }

    return value;
  }
}
