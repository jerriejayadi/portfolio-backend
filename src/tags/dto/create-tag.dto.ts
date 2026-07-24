import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class CreateTagDto {
  @ApiProperty({ example: 'React' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}
