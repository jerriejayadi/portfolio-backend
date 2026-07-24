import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsNotEmpty, Min } from 'class-validator';

export class CreateMediaDto {
  @ApiProperty({ example: 'uploads/uuid-photo.png' })
  @IsString()
  @IsNotEmpty()
  storageKey!: string;

  @ApiProperty({ example: 'image/png' })
  @IsString()
  @IsNotEmpty()
  mime!: string;

  @ApiProperty({ example: 20480 })
  @IsInt()
  @Min(0)
  size!: number;

  @ApiPropertyOptional({ example: 1200 })
  @IsOptional()
  @IsInt()
  @Min(0)
  width?: number;

  @ApiPropertyOptional({ example: 800 })
  @IsOptional()
  @IsInt()
  @Min(0)
  height?: number;

  @ApiPropertyOptional({ example: 'A photo' })
  @IsOptional()
  @IsString()
  alt?: string;
}
