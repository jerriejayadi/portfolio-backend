import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';

export const GITHUB_USERNAME = /^[A-Za-z0-9-]{1,39}$/;

export class CreateConnectionDto {
  @ApiProperty({ example: 'Ada Lovelace' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiPropertyOptional({ example: 'Engineering Manager @ Acme' })
  @IsOptional()
  @IsString()
  role?: string | null;

  @ApiPropertyOptional({ example: 'octocat' })
  @IsOptional()
  @ValidateIf((_o, v) => v !== '' && v !== null)
  @Matches(GITHUB_USERNAME, {
    message: 'githubUsername is not a valid GitHub username',
  })
  githubUsername?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  photoId?: string | null;

  @ApiPropertyOptional({ example: 'https://www.linkedin.com/in/your-name' })
  @IsOptional()
  @IsString()
  linkedin?: string | null;

  @ApiPropertyOptional({ example: 'handle (without @)' })
  @IsOptional()
  @IsString()
  instagram?: string | null;

  @ApiPropertyOptional({ example: 'handle (without @)' })
  @IsOptional()
  @IsString()
  threads?: string | null;

  @ApiPropertyOptional({ example: 'handle (without @)' })
  @IsOptional()
  @IsString()
  x?: string | null;

  @ApiPropertyOptional({ example: 'https://your-site.com' })
  @IsOptional()
  @IsString()
  website?: string | null;

  @ApiPropertyOptional({
    description: "The person's own words, relayed by Jerrie",
  })
  @IsOptional()
  @IsString()
  testimony?: string | null;

  @ApiPropertyOptional({ description: 'Where Jerrie knows them from' })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  order?: number;

  @ApiPropertyOptional({
    description: 'How consent was given outside the form; never public',
  })
  @IsOptional()
  @IsString()
  consentNote?: string | null;
}
