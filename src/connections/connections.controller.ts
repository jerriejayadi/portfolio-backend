import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ConnectionsService } from './connections.service';
import { CreateConnectionDto } from './dto/create-connection.dto';
import { UpdateConnectionDto } from './dto/update-connection.dto';
import { PublishConnectionDto } from './dto/publish-connection.dto';
import { ReorderConnectionsDto } from './dto/reorder-connections.dto';

@ApiTags('Connections')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  @Get()
  @ApiOperation({ summary: 'List all connections (any status)' })
  list() {
    return this.connectionsService.list();
  }

  @Post()
  @ApiOperation({ summary: 'Create a connection and its invite token' })
  create(@Body() dto: CreateConnectionDto) {
    return this.connectionsService.create(dto);
  }

  // Declared before ':id' so "reorder" is never read as an id.
  @Patch('reorder')
  @ApiOperation({ summary: 'Set the display order of connections' })
  reorder(@Body() dto: ReorderConnectionsDto) {
    return this.connectionsService.reorder(dto.items);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one connection' })
  findOne(@Param('id') id: string) {
    return this.connectionsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a connection (person fields lock once they submit)',
  })
  update(@Param('id') id: string, @Body() dto: UpdateConnectionDto) {
    return this.connectionsService.update(id, dto);
  }

  @Post(':id/invite')
  @ApiOperation({ summary: 'Mark the invite as sent (draft → invited)' })
  invite(@Param('id') id: string) {
    return this.connectionsService.invite(id);
  }

  @Post(':id/publish')
  @ApiOperation({
    summary: 'Publish; needs recorded consent or a consent note',
  })
  publish(@Param('id') id: string, @Body() dto: PublishConnectionDto) {
    return this.connectionsService.publish(id, dto);
  }

  @Post(':id/hide')
  @ApiOperation({ summary: 'Hide from the public site' })
  hide(@Param('id') id: string) {
    return this.connectionsService.hide(id);
  }

  @Post(':id/regenerate-token')
  @ApiOperation({
    summary: 'Replace the invite token; the old link stops working',
  })
  regenerateToken(@Param('id') id: string) {
    return this.connectionsService.regenerateToken(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a connection' })
  remove(@Param('id') id: string) {
    return this.connectionsService.remove(id);
  }
}
