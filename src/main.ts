import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { setupSwagger } from './swagget.setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());

  configureApp(app);
  setupSwagger(app, 'docs');
  app.enableShutdownHooks();

  const port = app.get(ConfigService).getOrThrow<number>('app.port');
  await app.listen(port, '0.0.0.0');

  Logger.log(`Server listening on http://localhost:${port}`, 'Bootstrap');
}
void bootstrap();
