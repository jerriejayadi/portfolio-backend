import { Test, TestingModule } from '@nestjs/testing';
import { WhitelistService } from './whitelist.service';
import { PrismaService } from '../prisma/prisma.service';

describe('WhitelistService', () => {
  let service: WhitelistService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WhitelistService,
        {
          provide: PrismaService,
          useValue: {
            whitelist: {
              create: jest.fn(),
              findMany: jest.fn(),
              findUnique: jest.fn(),
              delete: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<WhitelistService>(WhitelistService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
