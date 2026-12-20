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

function GatewayNav({brand,site}) {
  return (
    <header className="absolute inset-x-0 top-0 z-20">
      <div className="site-container flex items-center justify-between py-5 text-white">
        <Link href="/" className="text-lg font-semibold tracking-normal">
          {brand}
        </Link>
        <nav className="hidden items-center gap-6 text-sm font-medium text-white/80 md:flex">
          <a className="transition hover:text-white" href="#modules">
            Modules
          </a>
          <a className="transition hover:text-white" href="#packages">
            Packages
          </a>
          <a className="transition hover:text-white" href="#faq">
            FAQ
          </a>
        </nav>
        <a
          href="#request-demo"
          className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-secondary shadow-sm transition hover:bg-primary hover:text-white"
        >
          {site?.cta || 'Request customization'}
        </a>
      </div>
    </header>
  );
}

export default async function BusinessGatewayPage({ searchParams: pendingSearchParams = {} }) {
  const searchParams = await pendingSearchParams;
  const [{packages,modules},site,settings] = await Promise.all([
    publishedCatalog(),published(prisma,'WEBSITE'),published(prisma,'SETTINGS'),
  ]);
  const brand = settings?.brand || 'RestaurantOps Gateway';
  const initialPackageInterest = packages.find(item => item.id === searchParams.package)?.id || '';
  const demoOpen = (await demoModules()).has('WEBSITE');
  const labels = Object.fromEntries(modules.map(m => [m.key, m.label]));

  return (
    <main className="min-h-screen [overflow-wrap:anywhere] bg-[#f4f7f5] text-textdark">
      <section
        className="relative min-h-[92vh] overflow-hidden bg-secondary text-white"
        style={{
          backgroundImage:
            "linear-gradient(90deg, rgba(18, 15, 13, 0.88), rgba(18, 15, 13, 0.58), rgba(18, 15, 13, 0.26)), url('/images/interior-2.jpg')",
          backgroundPosition: 'center',
          backgroundSize: 'cover',
        }}
      >
        <GatewayNav brand={brand} site={site} />
        <div className="site-container relative z-10 flex min-h-[92vh] items-center pb-16 pt-28">
          <div className="max-w-3xl">
            <h1 className="max-w-2xl text-5xl font-semibold leading-[1.02] text-white sm:text-6xl lg:text-7xl">
              {site?.heading || 'Restaurant automation system'}
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-white/80 sm:text-xl">
              {site?.description || 'A configurable operations platform for restaurants that need digital menus, online ordering, table QR, staff-assisted orders, kitchen visibility, inventory, and recipe stock control.'}
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              {demoOpen && <a
                href="/public"
                className="rounded-full bg-[#2f7d5b] px-6 py-3 text-sm font-semibold text-white shadow-lifted transition hover:bg-[#255f48]"
              >
                Explore the demo restaurant
              </a>}
              <a
                href="#request-demo"
                className="rounded-full border border-white/40 bg-white/12 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white hover:text-secondary"
              >
                {site?.cta || 'Request customization'}
              </a>
              <a
                href="#modules"
                className="rounded-full border border-white/30 px-6 py-3 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10"
              >
                Explore modules
              </a>
            </div>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 z-10 h-24 bg-gradient-to-t from-[#f4f7f5] to-transparent" />
      </section>

      {site && <section className="site-container space-y-6 py-12 [overflow-wrap:anywhere]">
        <h2 className="text-2xl font-semibold">{site.intro}</h2><p className="whitespace-pre-line">{site.services}</p>
        {site.stories.filter(row=>row.publish).map((row,i)=><blockquote className="border-l-4 border-emerald-800 pl-4" key={i}>
          <p>{row.text}</p><cite>{row.name}</cite></blockquote>)}
      </section>}
      <section className="py-20">
        <div className="site-container grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <h2 className="text-3xl font-semibold leading-tight text-secondary sm:text-4xl">
              Restaurants need systems that match service speed.
            </h2>
            <p className="mt-5 text-base leading-8 text-neutral-700">
              Many restaurants run public ordering, table service, stock updates, staff handoffs, and WhatsApp follow-up
              through disconnected tools. This gateway introduces a focused product foundation that brings those flows
              into one configurable restaurant operations layer.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              ['Current pressure', 'Manual order taking, changing menus, stock surprises, and weak operational visibility.'],
              ['Product answer', 'A modular restaurant automation system that can start small and expand carefully.'],
              ['Your proposal', 'Compare setup and recurring prices before requesting a quote.'],
              ['Next step', 'Tell us which services you need and how your restaurant works.'],
            ].map(([title, description]) => (
              <article key={title} className="rounded-lg border border-neutral-200 bg-white p-6 shadow-soft">
                <h3 className="text-lg font-semibold text-secondary">{title}</h3>
                <p className="mt-3 text-sm leading-6 text-neutral-700">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="modules" className="bg-white py-20">
        <div className="site-container">
          <SectionHeading
            title="Core restaurant automation modules"
            description="Explore the capabilities available for your restaurant."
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
          <SectionHeading title="Package comparison" description="Indicative pricing in each package currency. Optional modules change the estimate. We confirm the final scope and fees in a separate quotation." />
          {packages.length ? <div className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {packages.map(item => <article key={item.id} className="flex flex-col gap-5 rounded-lg border border-neutral-200 bg-white p-6">
              <h3 className="text-2xl font-semibold text-secondary">{item.name}</h3>
              <p className="text-sm leading-relaxed text-neutral-700">{item.description}</p>
              <div className="border-y border-neutral-200 py-4 tabular-nums">
                <strong className="text-xl">{item.currency} {item.monthly}</strong> per month
                <p className="mt-1 text-sm">{item.annual} annually &middot; {item.setup} setup</p>
              </div>
              <ul className="mb-2 flex-1 list-inside list-disc space-y-1 text-sm">{item.included.map(key => <li key={key}>{labels[key]}</li>)}</ul>
              <a className="rounded-full bg-[#143a31] px-4 py-3 text-center font-semibold text-white" href={'/?package=' + item.id + '#request-demo'}>Customize {item.name}</a>
            </article>)}
          </div> : <p className="mt-6 text-center">No packages are published yet. You can still request a custom proposal.</p>}
        </div>
      </section>

      <section id="request-demo" className="bg-[#143a31] py-20 text-white">
        <div className="site-container grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
          <div>
            <h2 className="text-3xl font-semibold leading-tight text-white sm:text-4xl">
              Tell us what to customize.
            </h2>
            <p className="mt-5 text-base leading-8 text-white/75">
              Tell us about your restaurant and the services you need. We will review your application before preparing a quote. No account or subscription is created.
            </p>
            {demoOpen && <a
              href="/public"
              className="mt-8 inline-flex rounded-full border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white hover:text-secondary"
            >
              Explore the demo restaurant
            </a>}
          </div>
          <GatewayLeadForm key={initialPackageInterest} packages={packages} modules={modules} initialPackageInterest={initialPackageInterest} />
        </div>
      </section>

      <section id="faq" className="py-20">
        <div className="site-container">
          <SectionHeading
            title="Common questions"
            description="Learn how applications and demonstrations work."
          />
          <div className="mx-auto mt-12 max-w-4xl divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
            {(site?.faq || faqs).map((item,i) => (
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
          <div className="flex flex-wrap gap-3">
            {demoOpen && <a href="/public" className="rounded-full border border-neutral-300 px-4 py-2 text-sm font-semibold">
              Demo restaurant
            </a>}
            <a href="#request-demo" className="rounded-full bg-secondary px-4 py-2 text-sm font-semibold text-white">
              {site?.cta || 'Request customization'}
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
