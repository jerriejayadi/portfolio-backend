import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsNotEmpty,
} from 'class-validator';

export class CreateExperienceDto {
  @ApiProperty({ example: 'Frontend Engineer' })
  @IsString()
  @IsNotEmpty()
  role!: string;

  @ApiProperty({ example: 'Fintech Company' })
  @IsString()
  @IsNotEmpty()
  company!: string;

  @ApiPropertyOptional({ description: 'Media id for the company logo' })
  @IsOptional()
  @IsString()
  logoMediaId?: string;

  @ApiProperty({ example: '2023-01-01' })
  @IsDateString()
  startDate!: string;

  @ApiPropertyOptional({
    example: '2024-12-31',
    description: 'Ignored when isCurrent',
  })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  order?: number;

  @ApiPropertyOptional({ type: [String], description: 'Skill tag names' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
