import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { WhitelistModule } from '../whitelist/whitelist.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { SessionsService } from './sessions.service';
import { GoogleVerifierService } from './google-verifier.service';

@Module({
  imports: [
    UsersModule,
    WhitelistModule,
    PrismaModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          // `expiresIn` is a template-literal type ("1h", "30d", ...) that a
          // runtime config value cannot satisfy statically.
          expiresIn: configService.getOrThrow<string>(
            'ACCESS_TOKEN_TTL',
          ) as JwtSignOptions['expiresIn'],
        },
      }),
    }),
  ],
  providers: [
    AuthService,
    JwtAuthGuard,
    SessionsService,
    GoogleVerifierService,
  ],
  controllers: [AuthController],
  exports: [JwtAuthGuard, JwtModule],
})
export class AuthModule {}
