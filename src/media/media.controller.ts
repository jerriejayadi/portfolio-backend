import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MediaService } from './media.service';
import { PresignDto } from './dto/presign.dto';
import { CreateMediaDto } from './dto/create-media.dto';

@ApiTags('Media')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post('presign')
  @ApiOperation({ summary: 'Get a presigned R2 upload URL' })
  presign(@Body() dto: PresignDto) {
    return this.mediaService.presign(dto.filename, dto.contentType);
  }

  @Post()
  @ApiOperation({ summary: 'Save uploaded media metadata' })
  create(@Body() dto: CreateMediaDto) {
    return this.mediaService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List media (paginated)' })
  list(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.mediaService.list(
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete media file + record' })
  remove(@Param('id') id: string) {
    return this.mediaService.remove(id);
  }
}
