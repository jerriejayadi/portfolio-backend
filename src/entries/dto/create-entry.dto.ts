import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsNotEmpty,
  IsUrl,
  ValidateIf,
} from 'class-validator';

const TYPES = ['PROJECT', 'LAB', 'THOUGHT'] as const;
const STATUSES = [
  'DELIVERED',
  'ON_PROGRESS',
  'BETA',
  'ARCHIVED',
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

  @ApiPropertyOptional({
    description: 'Public source repository url. Send null or "" to clear it.',
    example: 'https://github.com/jerriejayadi/portfolio-v3',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUrl()
  repoUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Live production url. Send null or "" to clear it.',
    example: 'https://jerriejayadi.com',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUrl()
  liveUrl?: string | null;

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

  @ApiPropertyOptional({
    default: false,
    description: 'Show in the home list view\'s selected-work strip',
  })
  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({
    default: 0,
    description: 'Display order within the type; lower comes first',
  })
  @IsOptional()
  @IsInt()
  order?: number;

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
