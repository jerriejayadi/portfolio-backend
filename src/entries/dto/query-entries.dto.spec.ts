import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { QueryEntriesDto } from './query-entries.dto';

describe('QueryEntriesDto', () => {
  it('rejects an unknown status value', async () => {
    const dto = plainToInstance(QueryEntriesDto, { status: 'BOGUS' });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'status')).toBe(true);
  });

  it('accepts a valid status value', async () => {
    const dto = plainToInstance(QueryEntriesDto, { status: 'DRAFT' });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'status')).toBe(false);
  });

  it('accepts an undefined status', async () => {
    const dto = plainToInstance(QueryEntriesDto, {});
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'status')).toBe(false);
  });
});
