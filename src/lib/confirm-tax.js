export async function taxResponse(send) {
  const first = await (await send()).json();
  if (
    !first.quote ||
    !window.confirm(
      (document.documentElement.lang === 'ar' ? 'تأكيد الإجمالي شامل الضريبة ' : 'Confirm total including tax ') +
        first.quote
    )
  )
    return first;
  return (await send(first.quote)).json();
}
