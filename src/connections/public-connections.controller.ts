import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ConnectionsService } from './connections.service';

@ApiTags('Public')
@Controller('public/connections')
export class PublicConnectionsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  @Get()
  @ApiOperation({ summary: 'List published connections' })
  @ApiQuery({ name: 'featured', required: false, enum: ['true', 'false'] })
  list(@Query('featured') featured?: string) {
    return this.connectionsService.listPublic(featured === 'true');
  }
}
