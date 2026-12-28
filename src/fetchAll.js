// The database hands back at most 1,000 rows at a time. A company with many lots has far more,
// so these helpers keep asking until they have every row.
const PAGE = 1000;

export async function everyRow(makeQuery) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await makeQuery().range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
}

// Splits the lots into small groups and loads up to 6 groups at once.
export async function inGroups(ids, size, loadGroup) {
  const groups = [];
  for (let i = 0; i < ids.length; i += size) groups.push(ids.slice(i, i + size));
  const out = Array(groups.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, groups.length) }, async () => {
    while (next < groups.length) { const i = next++; out[i] = await loadGroup(groups[i]); }
  }));
  return out.flat();
}

// Rows sorted into one list per lot.
export function rowsByLot(rows) {
  const map = new Map();
  rows.forEach((r) => { const id = String(r.lot_id); if (!map.has(id)) map.set(id, []); map.get(id).push(r); });
  return map;
}
