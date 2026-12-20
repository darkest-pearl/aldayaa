// Defense in depth until composite foreign keys cover all restaurant relations.
// Compare materialized relations only. Callers must still scope the root query and
// filter or explicitly select ownership on any partially selected relations.
export function checkRelatedOwnership(value, parentId) {
  if (!value || typeof value !== 'object' || value instanceof Date) return;
  if (Array.isArray(value)) {
    for (const row of value) checkRelatedOwnership(row, parentId);
    return;
  }
  const owner = Object.hasOwn(value, 'restaurantId') ? value.restaurantId : parentId;
  if (parentId !== undefined && owner !== parentId) {
    throw new Error('Inconsistent restaurant ownership');
  }
  for (const [key, child] of Object.entries(value)) {
    if (key !== 'metadata' && child && typeof child === 'object') checkRelatedOwnership(child, owner);
  }
}
