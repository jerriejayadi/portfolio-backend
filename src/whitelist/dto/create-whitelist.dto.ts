import { ApiProperty } from '@nestjs/swagger';

export class CreateWhitelistDto {
  @ApiProperty({ example: 'jerrie@example.com' })
  email!: string;
}
