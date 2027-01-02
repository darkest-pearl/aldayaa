import { currencies } from './money.js';
export const drivers = {
  price: ['List price per restaurant per term', 'السعر لكل مطعم ومدة'],
  discount: ['Discount (bp)', 'الخصم (نقطة أساس)'],
  fee: ['Processing (bp)', 'المعالجة (نقطة أساس)'],
  restaurants: ['Restaurants', 'المطاعم'],
  allowance: ['Included tasks per month', 'المهام المشمولة شهرياً'],
  low: ['Low demand', 'طلب منخفض'],
  expected: ['Expected demand', 'طلب متوقع'],
  high: ['High demand', 'طلب مرتفع'],
  failure: ['Failed admissions (bp)', 'المهام الفاشلة (نقطة أساس)'],
  retry: ['Extra attempts (bp)', 'محاولات إضافية (نقطة أساس)'],
  accept: ['Accepted per completion (bp)', 'المقبول لكل إنجاز (نقطة أساس)'],
  hosting: ['Shared hosting', 'الاستضافة المشتركة'],
  database: ['Database', 'قاعدة البيانات'],
  worker: ['Workers', 'العاملات البرمجية'],
  monitor: ['Monitoring', 'المراقبة'],
  onboarding: ['Onboarding per restaurant', 'التهيئة لكل مطعم'],
  service: ['Increment per service per site', 'الزيادة لكل خدمة وموقع'],
  compute: ['Compute per attempt', 'الحوسبة لكل محاولة'],
  retained: ['Retained records per attempt', 'السجلات المحتفظ بها لكل محاولة'],
  storage: ['Storage and backup per 1,000 records', 'التخزين والنسخ لكل ألف سجل'],
  traffic: ['Sync traffic per attempt', 'حركة المزامنة لكل محاولة'],
  input: ['Input tokens per attempt', 'رموز الإدخال لكل محاولة'],
  output: ['Output tokens per attempt', 'رموز الإخراج لكل محاولة'],
  inRate: ['Input per million tokens', 'تكلفة مليون رمز إدخال'],
  outRate: ['Output per million tokens', 'تكلفة مليون رمز إخراج'],
  review: ['Review minutes per completion', 'دقائق المراجعة لكل إنجاز'],
  support: ['Support minutes per site', 'دقائق الدعم لكل موقع'],
  incident: ['Incident minutes per site', 'دقائق الحوادث لكل موقع'],
  minute: ['Human cost per minute', 'التكلفة البشرية للدقيقة'],
};
export const bundles = {
  single: ['Individual', 'فردية'],
  department: ['Department', 'قسم'],
  standalone: ['Standalone', 'مستقلة'],
  integrated: ['Integrated SaaS', 'نظام متكامل'],
  enterprise: ['Enterprise', 'مؤسسة'],
};
const ceil = (n, d) => (n + d - 1n) / d;
export function simulate(form, services) {
  const { revision, currency, term, bundle } = form;
  const check = (ok) => {
    if (!ok) throw Error('Invalid assumptions');
  };
  check(
    typeof revision === 'string' &&
      /^[A-Za-z0-9.-]{1,32}$/.test(revision) &&
      currencies.includes(currency) &&
      ['monthly', 'annual'].includes(term) &&
      Object.hasOwn(bundles, bundle)
  );
  check(services.length && new Set(services.map((s) => s.kind)).size === services.length);
  if (bundle === 'single' || bundle === 'standalone') check(services.length === 1);
  if (bundle === 'department') check(new Set(services.map((s) => s.department)).size === 1);
  check(services.every((s) => (bundle === 'standalone' ? s.mode === 'EXTERNAL' : s.mode !== 'EXTERNAL')));
  const a = {};
  for (const k of Object.keys(drivers)) {
    check(/^\d{1,12}$/.test(form[k]));
    a[k] = BigInt(form[k]);
  }
  check(
    a.restaurants &&
      a.allowance &&
      a.low <= a.expected &&
      a.expected <= a.high &&
      ['fee', 'accept', 'retry', 'failure', 'discount'].every((k) => a[k] <= 10000n)
  );
  const months = term === 'annual' ? 12n : 1n;
  const shared = (a.hosting + a.worker + a.database + a.monitor) * months;
  const net = (a.price * (10000n - a.discount)) / 10000n,
    receipt = net * a.restaurants;
  const outputs = ['low', 'expected', 'high'].map((band) => {
    const demand = a[band],
      count = demand > a.allowance ? a.allowance : demand;
    const admitted = count * months,
      retries = ceil(admitted * a.retry, 10000n),
      attempts = admitted + retries;
    const failed = ceil(admitted * a.failure, 10000n),
      completed = admitted - failed,
      accepted = (completed * a.accept) / 10000n;
    const model = ceil(attempts * (a.input * a.inRate + a.output * a.outRate), 1000000n);
    const records = attempts * a.retained;
    const support = (months * (a.support + a.incident) + completed * a.review) * a.minute;
    const incremental = a.service * months;
    const perSite =
      a.onboarding +
      incremental * BigInt(services.length) +
      attempts * (a.compute + a.traffic) +
      ceil(records * a.storage, 1000n) +
      model +
      support +
      ceil(net * a.fee, 10000n);
    const unit = net - perSite,
      variable = perSite * a.restaurants,
      cost = variable + shared;
    const ratio = (d) => (d ? ceil(cost, d * a.restaurants) : null);
    return {
      band,
      admitted,
      retries,
      failed,
      completed,
      accepted,
      unserved: (demand - count) * months,
      records,
      model,
      support,
      incremental,
      shared,
      variable,
      cost,
      receipt,
      contribution: unit * a.restaurants,
      marginBp: net ? (unit * 10000n) / net : null,
      afterShared: receipt - cost,
      breakEven: unit > 0n ? ceil(shared, unit) : null,
      perRestaurant: ratio(1n),
      perAdmission: ratio(admitted),
      perCompletion: ratio(completed),
      perAcceptance: ratio(accepted),
    };
  });
  return { revision, currency, term, bundle, outputs };
}
