import {Copy} from '../components/Language';
import {cookies} from 'next/headers';
import {localAmount,translate} from '../lib/locale';
import { prisma } from '../lib/prisma';
import { published } from '../lib/platform-versions';
import { demoModules } from '../lib/entitlements';
import { publishedCatalog } from '../lib/commercial';
export const dynamic = 'force-dynamic';
import Link from 'next/link';
import GatewayLeadForm from '../components/GatewayLeadForm';

const fallback = {
  title: 'Restaurant automation system | Platform gateway',
  description:
    'A restaurant automation gateway for digital menus, ordering, table QR, kitchen queue, inventory, recipes, and configurable restaurant operations.',
};

export async function generateMetadata() {
  const site = await published(prisma, 'WEBSITE');
  return site ? {title:site.seoTitle,description:site.seoDescription} : fallback;
}

const faqs = [
  {
    question: 'What happens after I apply?',
    answer:
      'We review your requirements and confirm scope with you before preparing a quotation. No payment is taken.',
  },
  {
    question: 'Can we see the live restaurant experience?',
    answer:
      'Use the demo link when available or ask us for a guided tour.',
  },
  {
    question: 'Does this include subscriptions or payments?',
    answer:
      'No. Requesting a proposal does not start a subscription or authorize a charge.',
  },
  {
    question: 'Can modules be customized for a restaurant?',
    answer:
      'Yes. Choose optional modules with a package or tell us about a custom workflow.',
  },
];

function SectionHeading({ title, description }) {
  return (
    <div className="mx-auto max-w-3xl text-center">
      <h2 className="text-3xl font-semibold leading-tight text-secondary sm:text-4xl">{title}</h2>
      {description ? <p className="mt-4 text-base text-neutral-700 sm:text-lg">{description}</p> : null}
    </div>
  );
}

function GatewayNav({brand,site,lang}) {
  const ar=lang==='ar';
  return (
    <header className="absolute inset-x-0 top-0 z-20">
      <div className="site-container flex items-center justify-between py-5 text-white">
        <Link href="/" className="text-lg font-semibold tracking-normal">
          {brand}
        </Link>
        <nav className="hidden items-center gap-6 text-sm font-medium text-white/80 md:flex">
          <Link href="/customer">{ar?'حساب العميل':'Customer portal'}</Link>
          <a className="transition hover:text-white" href="#modules">
            <Copy>Modules</Copy>
          </a>
          <a className="transition hover:text-white" href="#packages">
            <Copy>Packages</Copy>
          </a>
          <a className="transition hover:text-white" href="#faq">
            <Copy>FAQ</Copy>
          </a>
        </nav>
        <a
          href="#request-demo"
          className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-secondary shadow-sm transition hover:bg-primary hover:text-white"
        >
          {site?.cta || translate(lang,'Request customization')}
        </a>
      </div>
    </header>
  );
}

export default async function BusinessGatewayPage({ searchParams: pendingSearchParams = {} }) {
  const lang=(await cookies()).get('language')?.value||'en';
  const ar=lang==='ar';
  const searchParams = await pendingSearchParams;
  const [{packages,modules},site,settings] = await Promise.all([
    publishedCatalog(),published(prisma,'WEBSITE'),published(prisma,'SETTINGS'),
  ]);
  const brand = settings?.brand || 'RestaurantOps';
  const initialPackageInterest = packages.find(item => item.id === searchParams.package)?.id || '';
  const demoOpen = (await demoModules()).has('WEBSITE');
  const labels = Object.fromEntries(modules.map(m => [m.key, m.label]));

  return (
    <main className="min-h-screen [overflow-wrap:anywhere] bg-[#f4f7f5] text-textdark">
      <section
        className="gateway-hero relative overflow-hidden text-white"
      >
        <div aria-hidden="true" className="gateway-image"/>
        <GatewayNav brand={brand} site={site} lang={lang} />
        <div className="site-container relative z-10 flex min-h-[min(82vh,810px)] items-center pb-20 pt-32">
          <div className="gateway-intro">
            <h1 className="text-5xl font-semibold text-white sm:text-6xl lg:text-7xl">
              {site?.heading || (ar?'مطعمك من الطاولة إلى المطبخ':'From table to kitchen, in sync.')}
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-white/80 sm:text-xl">
              {site?.description || (ar?'اربط قوائم الطعام الرقمية وطلبات الطاولات بشاشة المطبخ وتابع استهلاك المكونات مع كل طلب.':'Connect digital menus and table orders to your kitchen queue. Track ingredients as dishes leave the pass.')}
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              {demoOpen && <a
                href="/public"
                className="rounded-full bg-[#2f7d5b] px-6 py-3 text-sm font-semibold text-white shadow-lifted transition hover:bg-[#255f48]"
              >
                <Copy>Explore the demo restaurant</Copy>
              </a>}
              <a
                href="#request-demo"
                className="rounded-full border border-white/40 bg-white/12 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white hover:text-secondary"
              >
                {site?.cta || translate(lang,'Request customization')}
              </a>
              <a
                href="#modules"
                className="rounded-full border border-white/30 px-6 py-3 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10"
              >
                <Copy>Explore modules</Copy>
              </a>
            </div>
          </div>
        </div>

      </section>

      {site && <section className="site-container space-y-6 py-12 [overflow-wrap:anywhere]">
        <h2 className="text-2xl font-semibold">{site.intro}</h2><p className="whitespace-pre-line">{site.services}</p>
        {site.stories.filter(row=>row.publish).map((row,i)=><blockquote className="border-l-4 border-emerald-800 pl-4" key={i}>
          <p>{row.text}</p><cite>{row.name}</cite></blockquote>)}
      </section>}
      <section className="site-container grid gap-7 py-12 md:grid-cols-3">
        {(ar?['قارن الباقات والخدمات','اختر ما يناسب مطعمك','راجع عرض السعر قبل الموافقة']:['Compare packages and fees','Choose the services you need','Review a quote before you commit']).map((step,index)=>
        <p key={step} className="flex items-center gap-4 font-semibold text-emerald-950"><span className="text-2xl font-light text-emerald-700">0{index+1}</span>{step}</p>)}
      </section>

      <section id="modules" className="bg-white py-20">
        <div className="site-container">
          <SectionHeading
            title={ar?'خدمات المطعم':'Restaurant services'}

          />
          <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {modules.map((module) => (
              <article key={module.label} className="rounded-lg border border-neutral-200 bg-[#f9fbfa] p-6">
                <h3 className="text-xl font-semibold text-secondary">{module.label}</h3>
                <p className="mt-3 text-sm leading-6 text-neutral-700">{module.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="packages" className="py-20">
        <div className="site-container">
          <SectionHeading title={translate(lang,'Package comparison')} description={ar?'الأسعار تقديرية وتُعتمد الرسوم النهائية في عرض السعر.':"Indicative pricing in each package currency. Optional modules change the estimate. We confirm the final scope and fees in a separate quotation."} />
          {packages.length ? <div className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {packages.map(item => <article key={item.id} className="flex flex-col gap-5 rounded-lg border border-neutral-200 bg-white p-6">
              <h3 className="text-2xl font-semibold text-secondary">{item.name}</h3>
              <p className="text-sm leading-relaxed text-neutral-700">{item.description}</p>
              <div className="border-y border-neutral-200 py-4 tabular-nums">
                <strong className="text-xl">{lang==='ar'?localAmount(lang,item.monthly,item.currency):item.currency+' '+item.monthly}</strong> <Copy>per month</Copy>
                <p className="mt-1 text-sm">{ar?localAmount(lang,item.annual,item.currency):item.annual} {ar?'سنوياً':'annually'} &middot; {ar?localAmount(lang,item.setup,item.currency):item.setup} {ar?'للتأسيس':'setup'}</p>
              </div>
              <ul className="mb-2 flex-1 list-inside list-disc space-y-1 text-sm">{item.included.map(key => <li key={key}>{labels[key]}</li>)}</ul>
              <a className="rounded-full bg-[#143a31] px-4 py-3 text-center font-semibold text-white" href={'/?package=' + item.id + '#request-demo'}><Copy>Customize</Copy> {item.name}</a>
            </article>)}
          </div> : <p className="mt-6 text-center">{ar?'لا توجد باقات منشورة بعد. يمكنك طلب عرض مخصص.':'No packages are published yet. You can still request a custom proposal.'}</p>}
        </div>
      </section>

      <section id="request-demo" className="bg-[#143a31] py-20 text-white">
        <div className="site-container grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
          <div>
            <h2 className="text-3xl font-semibold leading-tight text-white sm:text-4xl">
              <Copy>Tell us what to customize.</Copy>
            </h2>
            <p className="mt-5 text-base leading-8 text-white/75">
              {ar?'أخبرنا عن مطعمك. سنراجع الطلب قبل إعداد العرض دون إنشاء حساب أو اشتراك.':'Tell us about your restaurant. We review your application before preparing a quote. No account or subscription is created.'}
            </p>
            {demoOpen && <a
              href="/public"
              className="mt-8 inline-flex rounded-full border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white hover:text-secondary"
            >
              <Copy>Explore the demo restaurant</Copy>
            </a>}
          </div>
          <GatewayLeadForm key={initialPackageInterest} packages={packages} modules={modules} initialPackageInterest={initialPackageInterest} />
        </div>
      </section>

      <section id="faq" className="py-20">
        <div className="site-container">
          <SectionHeading
            title={translate(lang,'Common questions')}

          />
          <div className="mx-auto mt-12 max-w-4xl divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
            {(site?.faq || (ar?[
        {question:'ماذا بعد تقديم الطلب؟',answer:'نراجع متطلباتك ونؤكد نطاق العمل قبل إعداد العرض.'},
        {question:'كيف أجرب المنصة؟',answer:'استخدم رابط المطعم التجريبي عند توفره أو اطلب جولة.'},
        {question:'هل يبدأ الاشتراك فوراً؟',answer:'طلب العرض لا ينشئ اشتراكاً ولا يسمح بتحصيل رسوم.'},
        {question:'هل يمكن تخصيص الباقة؟',answer:'اختر الخدمات الإضافية أو صف احتياجات مطعمك.'}]:faqs)).map((item,i) => (
              <article key={i} className="p-6">
                <h3 className="text-lg font-semibold text-secondary">{item.question}</h3>
                <p className="mt-3 text-sm leading-6 text-neutral-700">{item.answer}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-neutral-200 bg-white py-10">
        <div className="site-container flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-base font-semibold text-secondary">{brand}</p>
            <p className="mt-1 text-sm text-neutral-600">{site?.contact || settings?.contact || 'Menus, orders and restaurant operations in one place.'}</p>
            <p className="text-sm">{settings?.support}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/customer">{ar?'حساب العميل':'Customer portal'}</Link>
            {demoOpen && <a href="/public" className="rounded-full border border-neutral-300 px-4 py-2 text-sm font-semibold">
              <Copy>Demo restaurant</Copy>
            </a>}
            <a href="#request-demo" className="rounded-full bg-secondary px-4 py-2 text-sm font-semibold text-white">
              {site?.cta || translate(lang,'Request customization')}
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
