import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InviteService } from './invite.service';
import { SubmitInviteDto } from './dto/submit-invite.dto';
import {
  PresignInvitePhotoDto,
  RegisterInvitePhotoDto,
} from './dto/invite-photo.dto';

@ApiTags('Public')
@Controller('public/invite')
export class PublicInviteController {
  constructor(private readonly inviteService: InviteService) {}

  @Get(':token')
  @ApiOperation({ summary: 'Read the invite form for this link' })
  get(@Param('token') token: string) {
    return this.inviteService.get(token);
  }

  @Put(':token')
  @ApiOperation({ summary: 'Submit the invite form and accept the terms' })
  submit(@Param('token') token: string, @Body() dto: SubmitInviteDto) {
    return this.inviteService.submit(token, dto);
  }

  @Post(':token/photo/presign')
  @ApiOperation({ summary: 'Presigned upload URL for the profile photo' })
  presignPhoto(
    @Param('token') token: string,
    @Body() dto: PresignInvitePhotoDto,
  ) {
    return this.inviteService.presignPhoto(token, dto);
  }

  @Post(':token/photo')
  @ApiOperation({ summary: 'Attach an uploaded photo' })
  registerPhoto(
    @Param('token') token: string,
    @Body() dto: RegisterInvitePhotoDto,
  ) {
    return this.inviteService.registerPhoto(token, dto);
  }
}
