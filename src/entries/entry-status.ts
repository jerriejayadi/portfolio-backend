import { BadRequestException } from '@nestjs/common';
import { EntryType, EntryStatus } from '../../generated/prisma/client.js';

/**
 * Projects and labs share one vocabulary: the difference between them is the
 * kind of work, not the states that work can be in. THOUGHT keeps its own.
 *
 * ARCHIVED covers work that was built but never launched, or discontinued.
 */
const WORK_STATUSES: EntryStatus[] = [
  'ON_PROGRESS',
  'DELIVERED',
  'BETA',
  'ARCHIVED',
];

export const STATUSES_BY_TYPE: Record<EntryType, EntryStatus[]> = {
  PROJECT: WORK_STATUSES,
  LAB: WORK_STATUSES,
  THOUGHT: ['ESSAY', 'DRAFT'],
};

export function assertValidStatus(type: EntryType, status: EntryStatus): void {
  if (!STATUSES_BY_TYPE[type]?.includes(status)) {
    throw new BadRequestException(
      `Status "${status}" is not valid for type "${type}"`,
    );
  }
}
