import { ApiProperty } from '@nestjs/swagger';

export class getProfileDto {
  @ApiProperty({ example: 'jerrie@example.com' })
  email!: string;

  @ApiProperty({ example: 'Jerrie' })
  name!: string;

  @ApiProperty({ example: 'user', enum: ['admin', 'user'] })
  role!: string;

  @ApiProperty({ example: 'https://example.com/avatar.jpg', required: false })
  avatarUrl?: string | null;
}
