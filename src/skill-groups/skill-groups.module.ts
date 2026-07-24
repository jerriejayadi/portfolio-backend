import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsModule } from '../tags/tags.module';
import { SkillGroupsService } from './skill-groups.service';
import { SkillGroupsController } from './skill-groups.controller';
import { PublicSkillGroupsController } from './public-skill-groups.controller';

@Module({
  imports: [AuthModule, TagsModule],
  controllers: [SkillGroupsController, PublicSkillGroupsController],
  providers: [SkillGroupsService],
  exports: [SkillGroupsService],
})
export class SkillGroupsModule {}
