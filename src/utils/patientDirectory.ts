type Cursor = { updatedAtIso: string; id: string };
type Page<T> = { patients: T[]; nextCursor: Cursor | null; hasMore: boolean };

// Start from the exact microsecond SQL cursor endpoint. The bootstrap timestamp
// is rounded to milliseconds and cannot safely resume a page of tied records.
export async function readPatientDirectory<T extends {id:string}>(
  fetchPage: (cursor: Cursor | null) => Promise<Page<T>>,
  current: () => boolean,
  expected: number | undefined,
  stillCurrent: () => Promise<boolean>
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let cursor: Cursor | null = null;
  for (;;) {
    if (!current()) throw new Error('DIRECTORY_CANCELLED');
    const page: Page<T> = await fetchPage(cursor);
    if (!current()) throw new Error('DIRECTORY_CANCELLED');
    if (!Array.isArray(page.patients) || typeof page.hasMore !== 'boolean') throw new Error('DIRECTORY_INVALID');
    for (const patient of page.patients) {
      if (!patient.id || seen.has(patient.id)) throw new Error('DIRECTORY_DUPLICATE');
      seen.add(patient.id);
      rows.push(patient);
    }
    if (!page.hasMore) break;
    const next = page.nextCursor;
    if (!next?.id || !next.updatedAtIso || !page.patients.length ||
        next.id !== page.patients[page.patients.length - 1].id) throw new Error('DIRECTORY_CURSOR');
    cursor = next;
  }
  // Above 50k the server count may be an estimate.
  if (expected !== undefined && expected < 50000 && rows.length !== expected) throw new Error('DIRECTORY_INCOMPLETE');
  if (!(await stillCurrent()) || !current()) throw new Error('DIRECTORY_CHANGED');
  return rows;
}
