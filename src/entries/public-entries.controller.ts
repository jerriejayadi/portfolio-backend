import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { EntriesService } from './entries.service';
import { QueryEntriesDto } from './dto/query-entries.dto';
import { EntryType } from '../../generated/prisma/client.js';

@ApiTags('Public')
@Controller('public/entries')
export class PublicEntriesController {
  constructor(private readonly entriesService: EntriesService) {}

  @Get()
  @ApiOperation({ summary: 'List published entries' })
  list(@Query() query: QueryEntriesDto) {
    return this.entriesService.listPublic(query);
  }

  @Get(':type/:slug')
  @ApiOperation({ summary: 'Get one published entry by type + slug' })
  findOne(@Param('type') type: string, @Param('slug') slug: string) {
    return this.entriesService.findPublishedBySlug(type as EntryType, slug);
  }
}
