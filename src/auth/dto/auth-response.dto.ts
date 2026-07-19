import { ApiProperty } from '@nestjs/swagger';

export class AuthResponseDto {
  @ApiProperty({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  accessToken!: string;

  @ApiProperty({ example: 'jerrie@example.com' })
  email!: string;

  @ApiProperty({ example: 'Jerrie' })
  name!: string;

  @ApiProperty({ example: 'user', enum: ['admin', 'user'] })
  role!: string;

  @ApiProperty({ example: 'https://example.com/avatar.jpg', required: false })
  avatarUrl?: string | null;
}
