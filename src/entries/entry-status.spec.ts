import { BadRequestException } from '@nestjs/common';
import { STATUSES_BY_TYPE, assertValidStatus } from './entry-status';

describe('entry-status', () => {
  it('maps each type to its allowed statuses', () => {
    expect(STATUSES_BY_TYPE.PROJECT).toEqual([
      'ON_PROGRESS',
      'DELIVERED',
      'BETA',
      'ARCHIVED',
    ]);
    expect(STATUSES_BY_TYPE.LAB).toEqual(STATUSES_BY_TYPE.PROJECT);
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
    expect(() => assertValidStatus('LAB', 'DRAFT')).toThrow(
      BadRequestException,
    );
    expect(() => assertValidStatus('THOUGHT', 'ARCHIVED')).toThrow(
      BadRequestException,
    );
  });

  it('lets projects and labs share the same statuses', () => {
    expect(() => assertValidStatus('LAB', 'DELIVERED')).not.toThrow();
    expect(() => assertValidStatus('PROJECT', 'BETA')).not.toThrow();
    expect(() => assertValidStatus('PROJECT', 'ARCHIVED')).not.toThrow();
  });

  it('no longer offers the retired SNIPPET status', () => {
    expect(() => assertValidStatus('LAB', 'SNIPPET')).toThrow(
      BadRequestException,
    );
  });
});
