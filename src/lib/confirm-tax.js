export function confirmQuote(q) {
  const ar = document.documentElement.lang === 'ar';
  return window.confirm(
    [
      ar ? 'مراجعة الطلب' : 'Review order',
      ...q.items.map((x) => x.quantity + ' × ' + x.name + ' · ' + x.amount),
      q.tax == null ? (ar ? 'الضريبة غير مصنفة' : 'Tax unclassified') : (ar ? 'الضريبة ' : 'Tax ') + q.tax,
      (ar ? 'تأكيد الإجمالي ' : 'Confirm total ') + q.total,
    ].join('\n')
  );
}
export async function taxResponse(send) {
  let result = await (await send()).json();
  for (let i = 0; i < 2 && result.quote; i++) {
    if (!confirmQuote(result.quote)) break;
    result = await (await send(result.quote.token)).json();
  }
  return result;
}
