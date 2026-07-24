import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsModule } from '../tags/tags.module';
import { ProfileService } from './profile.service';
import { ProfileController } from './profile.controller';
import { PublicProfileController } from './public-profile.controller';

@Module({
  imports: [AuthModule, TagsModule],
  controllers: [ProfileController, PublicProfileController],
  providers: [ProfileService],
  exports: [ProfileService],
})
export class ProfileModule {}
