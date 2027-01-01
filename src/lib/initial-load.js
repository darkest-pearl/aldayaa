// Coalesce effect teardown and remount in the same turn, before starting I/O.
// The cleanup cancels only pending starts. A manual refresh still runs immediately.
export function initialLoad(load) {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) void load();
  });
  return () => {
    cancelled = true;
  };
}
