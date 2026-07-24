import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkillGroupsService } from './skill-groups.service';
import { QuerySkillGroupsDto } from './dto/query-skill-groups.dto';

@ApiTags('Public')
@Controller('public/skill-groups')
export class PublicSkillGroupsController {
  constructor(private readonly service: SkillGroupsService) {}

  @Get()
  @ApiOperation({ summary: 'List published skill groups' })
  list(@Query() query: QuerySkillGroupsDto) {
    return this.service.listPublic(query);
  }
}
