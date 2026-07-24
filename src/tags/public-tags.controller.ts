import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { TagsService } from './tags.service';

@ApiTags('Public')
@Controller('public/tags')
export class PublicTagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  @ApiOperation({ summary: 'Tags used on published content' })
  findPublic() {
    return this.tagsService.findPublic();
  }
}
