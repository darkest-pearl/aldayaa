const fields = [
  'currency',
  'basic',
  'allowance',
  'extra',
  'bonus',
  'adjustment',
  'deduction',
  'offset',
  'gross',
  'net',
];
function cell(v) {
  const s = String(v).replace(/[\r\n\t]/g, ' ');
  return '"' + (/^[\s\u0000-\u001f\uFEFF]*[=+\-@＝＋－＠]/u.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
}
export function exportRows(lines) {
  return [
    ['month', 'number', 'name', ...fields],
    ...lines.map((x) => [x.month, x.employee.number, x.employee.name, ...fields.map((k) => x.amounts[k])]),
  ]
    .map((row) => row.map(cell).join(','))
    .join('\r\n');
}
