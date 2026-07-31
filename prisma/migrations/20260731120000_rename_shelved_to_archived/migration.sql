-- Rename in place: no rows are rewritten and no value is dropped.
ALTER TYPE "EntryStatus" RENAME VALUE 'SHELVED' TO 'ARCHIVED';
