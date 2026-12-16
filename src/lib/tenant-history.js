// Stable keyset even if a previous row was deleted. Only a sort boundary,
// never an unscoped resource lookup. createdAt is PostgreSQL timestamp(3).
const size = 50;

export function historyPage(request) {
  const cursor = new URL(request.url).searchParams.get('before');
  const page = { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: size + 1 };
  if (!cursor) return { page, boundary: {} };
  const separator = cursor.indexOf('|');
  const createdAt = new Date(cursor.slice(0, separator));
  const id = cursor.slice(separator + 1);
  if (separator !== 24 || !Number.isFinite(createdAt.getTime()) || !id || id.length > 256 || id.includes('\0')) {
    throw Object.assign(new Error('Invalid history cursor'), { status: 400 });
  }
  return { page, boundary: { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] } };
}

export function historyResult(rows) {
  const last = rows[size - 1];
  const next = rows.length > size ? last.createdAt.toISOString() + '|' + last.id : null;
  return { records: rows.slice(0, size), next };
}
