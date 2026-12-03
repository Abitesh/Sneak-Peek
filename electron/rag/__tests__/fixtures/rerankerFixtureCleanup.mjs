import fs from 'node:fs';

// Test-only: a failed exit barrier must leave fixture assets intact. Restore
// process globals even on failure, then retry transient recursive-rm errors
// using Node's bounded implementation (ENOTEMPTY, EBUSY, EPERM, etc.).
export async function cleanupRerankerFixture({ reset, restore, directories, remove = fs.rmSync }) {
  try {
    await reset();
  } finally {
    restore();
  }
  const failures = [];
  for (const dir of directories.filter(Boolean)) {
    try {
      remove(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Reranker fixture cleanup failed');
}
