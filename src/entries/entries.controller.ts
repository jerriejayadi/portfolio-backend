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
import { EntriesService } from './entries.service';
import { CreateEntryDto } from './dto/create-entry.dto';
import { UpdateEntryDto } from './dto/update-entry.dto';
import { QueryEntriesDto } from './dto/query-entries.dto';
import { ReorderEntriesDto } from './dto/reorder-entries.dto';

@ApiTags('Entries')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('entries')
export class EntriesController {
  constructor(private readonly entriesService: EntriesService) {}

  @Get()
  @ApiOperation({ summary: 'List all entries (incl. drafts)' })
  list(@Query() query: QueryEntriesDto) {
    return this.entriesService.listAdmin(query);
  }

  // Declared before ':id' so "reorder" is never read as an id.
  @Patch('reorder')
  @ApiOperation({ summary: 'Set the display order of entries' })
  reorder(@Body() dto: ReorderEntriesDto) {
    return this.entriesService.reorder(dto.items);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one entry by id' })
  findOne(@Param('id') id: string) {
    return this.entriesService.findOneAdmin(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create an entry' })
  create(@Body() dto: CreateEntryDto) {
    return this.entriesService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an entry' })
  update(@Param('id') id: string, @Body() dto: UpdateEntryDto) {
    return this.entriesService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an entry' })
  remove(@Param('id') id: string) {
    return this.entriesService.remove(id);
  }
}
