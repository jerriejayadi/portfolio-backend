import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';
import { GITHUB_USERNAME } from './create-connection.dto';

export class SubmitInviteDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  role?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_o, v) => v !== '' && v !== null)
  @Matches(GITHUB_USERNAME, {
    message: 'githubUsername is not a valid GitHub username',
  })
  githubUsername?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  testimony?: string | null;

  @ApiProperty({
    description: 'Must be true: agreeing to be shown on the site',
  })
  @Equals(true, { message: 'You need to accept the terms' })
  acceptTerms!: true;

  @ApiProperty({ example: '2026-11-26' })
  @IsString()
  termsVersion!: string;
}
