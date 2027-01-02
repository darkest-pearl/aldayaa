import { recommendations } from './integration-registry.js';
const instructions = {
  SAFETY: [
    'Escalate urgent observations to the safety lead now. Do not infer clearance.',
    'أبلغ مسؤول السلامة فوراً بالملاحظات العاجلة. لا تفترض التصريح.',
  ],
  INVENTORY: ['Recount stock in kg before adjusting quantities.', 'أعد جرد المخزون بالكيلوغرام قبل تعديل الكميات.'],
  PROCUREMENT: [
    'Check open requests before approving a purchase.',
    'راجع الطلبات المفتوحة قبل الموافقة على الشراء.',
  ],
  WORKFORCE: [
    'Confirm demand and peak staffing before scheduling.',
    'تحقق من الطلب وعدد الموظفين وقت الذروة قبل الجدولة.',
  ],
  SCHEDULER: ['Check availability and rest before publishing shifts.', 'تحقق من التوفر والراحة قبل نشر المناوبات.'],
  GENERAL_MANAGER: [
    'Resolve overlapping evidence with the department leads.',
    'راجع الأدلة المتداخلة مع مسؤولي الأقسام.',
  ],
};
export function packet(r, locale) {
  const ar = locale === 'ar',
    pick = (en, arabic) => (ar ? arabic : en);
  const { kind, mode, actual, input, version } = r;
  const next =
    mode !== 'NATIVE'
      ? recommendations[kind]
      : (instructions[kind] ??
        {
          2: [
            'Reconcile source documents before posting. Values in minor currency units.',
            'طابق المستندات قبل الترحيل. المبالغ بأصغر وحدة نقدية.',
          ],
          3: [
            'Verify staff records with HR. No employment decision.',
            'تحقق من السجلات مع الموارد البشرية. لا قرار وظيفي.',
          ],
          4: [
            'Check eligibility and consent before any guest contact.',
            'تحقق من الأهلية والموافقة قبل التواصل مع الضيف.',
          ],
        }[version] ?? ['Review exceptions with the responsible manager.', 'راجع الاستثناءات مع المدير المسؤول.']);
  const blocked =
    actual.accepted === false || Object.values(actual).includes(null) || /GAP|OUTSIDE/.test(actual.signals);
  return {
    locale,
    dir: ar ? 'rtl' : 'ltr',
    id: r.id,
    kind,
    mode,
    evidence: pick('Synthetic evidence', 'أدلة اصطناعية'),
    date: input.period,
    zone: input.zone,
    currency: mode === 'NATIVE' ? 'AED' : input.currency,
    facts: JSON.stringify(actual),
    recommendation:
      actual.accepted === false
        ? pick(
            'Reject this summary and request a fresh verified source.',
            'ارفض هذا الملخص واطلب مصدراً حديثاً موثوقاً.'
          )
        : next[+ar],
    uncertainty: blocked
      ? pick(
          'Evidence limited. Withhold unsupported conclusions.',
          'الأدلة محدودة. امتنع عن الاستنتاجات غير المدعومة.'
        )
      : pick('Only the indicated scope was checked.', 'تم فحص النطاق المحدد فقط.'),
    approval: pick('Request human approval before acting.', 'اطلب موافقة بشرية قبل التنفيذ.'),
  };
}
