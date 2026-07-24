import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

const THEMES = ['DARK', 'LIGHT'] as const;

export class UpdateSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsString() siteTitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() domain?: string;

  @ApiPropertyOptional({ enum: THEMES })
  @IsOptional()
  @IsIn(THEMES)
  theme?: (typeof THEMES)[number];

  @ApiPropertyOptional() @IsOptional() @IsString() github?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() linkedin?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() x?: string;
}
