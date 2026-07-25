import { BadRequestException } from '@nestjs/common';
import { STATUSES_BY_TYPE, assertValidStatus } from './entry-status';

describe('entry-status', () => {
  it('maps each type to its allowed statuses', () => {
    expect(STATUSES_BY_TYPE.PROJECT).toEqual(['DELIVERED', 'ON_PROGRESS']);
    expect(STATUSES_BY_TYPE.LAB).toEqual(['BETA', 'SNIPPET']);
    expect(STATUSES_BY_TYPE.THOUGHT).toEqual(['ESSAY', 'DRAFT']);
  });

  it('accepts a valid type/status pair', () => {
    expect(() => assertValidStatus('PROJECT', 'DELIVERED')).not.toThrow();
    expect(() => assertValidStatus('THOUGHT', 'DRAFT')).not.toThrow();
  });

  it('rejects a status that belongs to another type', () => {
    expect(() => assertValidStatus('PROJECT', 'ESSAY')).toThrow(
      BadRequestException,
    );
    expect(() => assertValidStatus('LAB', 'DELIVERED')).toThrow(
      BadRequestException,
    );
  });
});
