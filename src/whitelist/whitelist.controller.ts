import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { WhitelistService } from './whitelist.service';
import { CreateWhitelistDto } from './dto/create-whitelist.dto';

@ApiTags('Whitelist')
@Controller('whitelist')
export class WhitelistController {
  constructor(private readonly whitelistService: WhitelistService) {}

  @Post()
  @ApiOperation({ summary: 'Add an email to the whitelist' })
  @ApiResponse({ status: 201, description: 'Email whitelisted successfully.' })
  @ApiResponse({ status: 409, description: 'Email already whitelisted.' })
  create(@Body() createWhitelistDto: CreateWhitelistDto) {
    return this.whitelistService.create(createWhitelistDto);
  }

  @Get()
  @ApiOperation({ summary: 'List all whitelisted emails' })
  findAll() {
    return this.whitelistService.findAll();
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove an email from the whitelist' })
  @ApiResponse({ status: 404, description: 'Whitelist entry not found.' })
  remove(@Param('id') id: string) {
    return this.whitelistService.remove(id);
  }
}
