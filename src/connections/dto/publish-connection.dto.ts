import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class PublishConnectionDto {
  @ApiPropertyOptional({
    description: 'Required unless consent is already recorded',
  })
  @IsOptional()
  @IsString()
  consentNote?: string;
}
