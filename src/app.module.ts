import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validate } from './config/env.validation';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { WhitelistModule } from './whitelist/whitelist.module';
import { TagsModule } from './tags/tags.module';
import { StorageModule } from './storage/storage.module';
import { MediaModule } from './media/media.module';
import { EntriesModule } from './entries/entries.module';
import { ExperiencesModule } from './experiences/experiences.module';
import { SkillGroupsModule } from './skill-groups/skill-groups.module';
import { ProfileModule } from './profile/profile.module';
import { SettingsModule } from './settings/settings.module';
import { ConnectionsModule } from './connections/connections.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate }),
    PrismaModule,
    UsersModule,
    WhitelistModule,
    AuthModule,
    TagsModule,
    StorageModule,
    MediaModule,
    EntriesModule,
    ExperiencesModule,
    SkillGroupsModule,
    ProfileModule,
    SettingsModule,
    ConnectionsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
