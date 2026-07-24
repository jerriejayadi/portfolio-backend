import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ExperiencesService } from './experiences.service';
import { QueryExperiencesDto } from './dto/query-experiences.dto';

@ApiTags('Public')
@Controller('public/experiences')
export class PublicExperiencesController {
  constructor(private readonly service: ExperiencesService) {}

  @Get()
  @ApiOperation({ summary: 'List published experiences (timeline)' })
  list(@Query() query: QueryExperiencesDto) {
    return this.service.listPublic(query);
  }
}
