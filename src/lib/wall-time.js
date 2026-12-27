function reject(message) {
  throw Object.assign(Error(message), { status: 409 });
}
// Resolve only unambiguous wall times, including half-hour offsets.
export function instant(date, time, timeZone, duration = 0) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const wall = (ms) => {
    const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
    return Date.parse(p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':00Z');
  };
  const target = Date.parse(date + 'T' + time + ':00Z');
  const offsets = new Set(
    [-1, 0, 1].map((day) => {
      const ms = target + day * 86400000;
      return wall(ms) - ms;
    })
  );
  const valid = [...offsets].map((offset) => target - offset).filter((t) => wall(t) === target);
  if (valid.length !== 1 || wall(valid[0] + duration) !== target + duration)
    reject('Choose another time near the clock change');
  return new Date(valid[0]);
}
