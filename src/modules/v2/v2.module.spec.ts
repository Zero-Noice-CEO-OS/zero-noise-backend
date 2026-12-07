import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaModule } from '../../prisma/prisma.module';
import { PrismaService } from '../../prisma/prisma.service';
import { V2Controller } from './v2.controller';
import { V2Module } from './v2.module';

describe('V2 module', () => {
  it('wires the API without external keys or an active database connection', async () => {
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PrismaModule, V2Module],
    })
      .overrideProvider(ConfigService).useValue({ get: () => undefined })
      .overrideProvider(PrismaService).useValue({})
      .compile();
    expect(module.get(V2Controller)).toBeInstanceOf(V2Controller);
    await module.close();
  });
});
