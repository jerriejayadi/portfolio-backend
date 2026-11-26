import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class PresignInvitePhotoDto {
  @ApiProperty({ example: 'me.jpg' })
  @IsString()
  @IsNotEmpty()
  filename!: string;

  @ApiProperty({ example: 'image/jpeg' })
  @IsString()
  @IsNotEmpty()
  contentType!: string;

  @ApiProperty({
    example: 204800,
    description: 'File size in bytes; signed into the upload URL',
  })
  @IsInt()
  @Min(1)
  size!: number;
}

export class RegisterInvitePhotoDto {
  @ApiProperty({ description: 'Key returned by the presign call' })
  @IsString()
  @IsNotEmpty()
  key!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  width?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  height?: number;
}
