import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegisterDto {
  @ApiPropertyOptional({ example: 'Jerrie' })
  name?: string;

  @ApiProperty({ example: 'jerrie@example.com' })
  email!: string;

  @ApiProperty({ example: 'secret123', minLength: 8 })
  password!: string;
}
