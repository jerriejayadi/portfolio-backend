import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsModule } from '../tags/tags.module';
import { ExperiencesService } from './experiences.service';
import { ExperiencesController } from './experiences.controller';
import { PublicExperiencesController } from './public-experiences.controller';

@Module({
  imports: [AuthModule, TagsModule],
  controllers: [ExperiencesController, PublicExperiencesController],
  providers: [ExperiencesService],
  exports: [ExperiencesService],
})
export class ExperiencesModule {}
