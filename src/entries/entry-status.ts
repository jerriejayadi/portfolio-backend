import { BadRequestException } from '@nestjs/common';
import { EntryType, EntryStatus } from '../../generated/prisma/client.js';

export const STATUSES_BY_TYPE: Record<EntryType, EntryStatus[]> = {
  PROJECT: ['DELIVERED', 'ON_PROGRESS'],
  LAB: ['BETA', 'SNIPPET'],
  THOUGHT: ['ESSAY', 'DRAFT'],
};

export function assertValidStatus(type: EntryType, status: EntryStatus): void {
  if (!STATUSES_BY_TYPE[type]?.includes(status)) {
    throw new BadRequestException(
      `Status "${status}" is not valid for type "${type}"`,
    );
  }
}
