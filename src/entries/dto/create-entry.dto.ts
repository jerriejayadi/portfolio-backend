import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsNotEmpty,
} from 'class-validator';

const TYPES = ['PROJECT', 'LAB', 'THOUGHT'] as const;
const STATUSES = [
  'DELIVERED',
  'ON_PROGRESS',
  'BETA',
  'SNIPPET',
  'ESSAY',
  'DRAFT',
] as const;

export class CreateEntryDto {
  @ApiProperty({ enum: TYPES })
  @IsIn(TYPES)
  type!: (typeof TYPES)[number];

  @ApiProperty({ example: 'Logistics Fleet Dashboard' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional({ description: 'Defaults to a slug of the title' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiPropertyOptional({ description: 'Markdown body' })
  @IsOptional()
  @IsString()
  body?: string;

  @ApiProperty({ enum: STATUSES })
  @IsIn(STATUSES)
  status!: (typeof STATUSES)[number];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ example: 2024 })
  @IsOptional()
  @IsInt()
  year?: number;

  @ApiPropertyOptional({ type: [String], description: 'Tag names' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Ordered media ids; first = cover',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  galleryMediaIds?: string[];
}
