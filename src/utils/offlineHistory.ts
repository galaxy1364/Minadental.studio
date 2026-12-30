const limits = { appointments: 3000, treatments: 5000, labOrders: 3000, implants: 3000, financials: 5000 };
type Section = keyof typeof limits;
type Row = { id: string };
type History = Record<Section, Row[]>;
export interface HistoryPage {section: Section; items: Row[]; next: string | null; staffId: string}

// Stage the whole replacement until the last page and revision checks succeed.
export async function completeHistory<T extends History>(
  boot: T, staffId: string, current: () => boolean,
  get: (section: Section, before: string | null) => Promise<HistoryPage>,
  verify: () => Promise<boolean>
): Promise<T> {
  const sections = (Object.keys(limits) as Section[]).filter(k => boot[k]?.length >= limits[k]);
  if (!sections.length) return boot;
  const replacement: Partial<History> = {};
  for (const section of sections) {
    const rows = new Map<string, Row>();
    let before: string | null = null;
    for (;;) {
      if (!staffId || !current()) throw new Error('HISTORY_CANCELLED');
      const page: HistoryPage = await get(section, before);
      if (!current() || page.staffId !== staffId || page.section !== section ||
          !Array.isArray(page.items) || page.items.length > 400) throw new Error('HISTORY_INVALID');
      for (const item of page.items) {
        if (!item || typeof item.id !== 'string' || !item.id || rows.has(item.id)) throw new Error('HISTORY_INVALID_ROW');
        rows.set(item.id,item);
      }
      if (page.next === null) break;
      if (!page.next || page.next !== page.items.at(-1)?.id) throw new Error('HISTORY_CURSOR');
      before = page.next;
    }
    // Keep the initial newest-first list (including open checks) in its UI order.
    const ordered = boot[section].map(row => {
      const found = rows.get(row.id);
      if (!found) throw new Error('HISTORY_INCOMPLETE');
      rows.delete(row.id);
      return found;
    });
    replacement[section] = ordered.concat(Array.from(rows.values()));
  }
  if (!current() || !(await verify()) || !current()) throw new Error('HISTORY_CHANGED');
  return {...boot, ...replacement};
}
