import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class RenameTagDto {
  @ApiProperty({ example: 'React.js' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}
