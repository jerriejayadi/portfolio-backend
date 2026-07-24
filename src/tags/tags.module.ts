import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TagsService } from './tags.service';
import { TagsController } from './tags.controller';
import { PublicTagsController } from './public-tags.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '1h' },
      }),
    }),
  ],
  controllers: [TagsController, PublicTagsController],
  providers: [TagsService, JwtAuthGuard],
  exports: [TagsService],
})
export class TagsModule {}
