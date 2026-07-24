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
import { TagsService } from './tags.service';
import { CreateTagDto } from './dto/create-tag.dto';
import { RenameTagDto } from './dto/rename-tag.dto';

@ApiTags('Tags')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tags')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  @ApiOperation({ summary: 'Search tags (autocomplete)' })
  search(@Query('q') q?: string) {
    return this.tagsService.search(q);
  }

  @Post()
  @ApiOperation({ summary: 'Create a tag' })
  create(@Body() dto: CreateTagDto) {
    return this.tagsService.findOrCreateMany([dto.name]).then((t) => t[0]);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a tag (propagates everywhere)' })
  rename(@Param('id') id: string, @Body() dto: RenameTagDto) {
    return this.tagsService.rename(id, dto.name);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a tag and unlink it from all content' })
  remove(@Param('id') id: string) {
    return this.tagsService.remove(id);
  }
}
