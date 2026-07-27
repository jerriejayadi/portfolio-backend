import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsService } from './tags.service';
import { TagsController } from './tags.controller';
import { PublicTagsController } from './public-tags.controller';

@Module({
  imports: [AuthModule],
  controllers: [TagsController, PublicTagsController],
  providers: [TagsService],
  exports: [TagsService],
})
export class TagsModule {}
