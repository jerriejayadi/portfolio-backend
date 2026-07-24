import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TagsModule } from '../tags/tags.module';
import { EntriesService } from './entries.service';
import { EntriesController } from './entries.controller';
import { PublicEntriesController } from './public-entries.controller';

@Module({
  imports: [AuthModule, TagsModule],
  controllers: [EntriesController, PublicEntriesController],
  providers: [EntriesService],
  exports: [EntriesService],
})
export class EntriesModule {}
