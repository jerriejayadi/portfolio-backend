import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SkillGroupsService } from './skill-groups.service';
import { CreateSkillGroupDto } from './dto/create-skill-group.dto';
import { UpdateSkillGroupDto } from './dto/update-skill-group.dto';
import { QuerySkillGroupsDto } from './dto/query-skill-groups.dto';

@ApiTags('SkillGroups')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('skill-groups')
export class SkillGroupsController {
  constructor(private readonly service: SkillGroupsService) {}

  @Get()
  list(@Query() query: QuerySkillGroupsDto) {
    return this.service.listAdmin(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOneAdmin(id);
  }

  @Post()
  create(@Body() dto: CreateSkillGroupDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSkillGroupDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
