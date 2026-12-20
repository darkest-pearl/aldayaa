import { cache } from 'react';
import { publicModules } from '../../../../lib/entitlements';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getOperator } from '../../../../lib/auth';
import Link from 'next/link';
import { prisma } from '../../../../lib/prisma';
import {
  DEMO_RESTAURANT_SLUG,
  normalizeRestaurant,
} from '../../../../lib/restaurants';
import {
  createClientRestaurant,
  createTenantOwnerAccess,
  initializeRestaurantBasics,
  provisionRestaurantStarterContent,
} from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Client Restaurants | Platform Admin' };

const registryModules = cache(id => publicModules(id));

async function getClientRestaurants(page) {
  if (!process.env.DATABASE_URL) {
    return [];
  }

  try {
    const restaurants = await prisma.restaurant.findMany({
      skip: page * 20, take: 21,
      include: {
        onboarding: { select: { agreement: {select:{ revision:{select:{quotation:{select:{leadId:true}}}} }} } },
        _count: {
          select: {
            profiles: true,
            settings: true,
            menuItems: true,
            photos: true,
            restaurantUsers: true,
          },
        },
        restaurantUsers: {
          where: { role: 'OWNER' }, take: 1,
          select: { id: true, email: true, name: true, isActive: true },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: [
        { createdAt: 'asc' },
        { name: 'asc' }, { id: 'asc' },
      ],
    });

    return restaurants.map((restaurant) => ({
      ...normalizeRestaurant(restaurant),
      application: restaurant.onboarding?.agreement.revision.quotation.leadId,
      hasProfile: restaurant._count?.profiles > 0,
      hasSettings: restaurant._count?.settings > 0,
      hasStarterMenu: restaurant._count?.menuItems > 0,
      hasStarterGallery: restaurant._count?.photos > 0,
      tenantOwnerCount: restaurant.restaurantUsers?.length || 0,
      tenantOwner: restaurant.restaurantUsers?.[0] || null,
      tenantStaffCount: restaurant._count?.restaurantUsers || 0,
    }));
  } catch (error) {
    console.error('Failed to load client restaurant registry');
    return [];
  }
}

function formatDate(value) {
  if (!value) return 'Unknown';

  return new Intl.DateTimeFormat('en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function StatusPill({ children }) {
  return (
    <span className="inline-flex w-fit rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
      {children}
    </span>
  );
}

function SetupPill({ ready, children }) {
  return (
    <span
      className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${
        ready ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'
      }`}
    >
      {children}
    </span>
  );
}

async function TenantActionLinks({ restaurant }) {
  const modules = await registryModules(restaurant.id);
  const tenantHref = `/r/${restaurant.slug}`;
  const fullyInitialized = restaurant.hasProfile && restaurant.hasSettings;

  if (!fullyInitialized || !modules.has('WEBSITE')) {
    return (
      <div className="max-w-xs rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
        Public access requires an active site, profile, settings and a website grant.
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Link
        href={`/r/${restaurant.slug}`}
        className="rounded-md border border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-800 transition hover:border-emerald-800 hover:text-emerald-800"
      >
        Public site
      </Link>
      {modules.has('MENU') && <Link
        href={`/r/${restaurant.slug}/menu`}
        className="rounded-md border border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-800 transition hover:border-emerald-800 hover:text-emerald-800"
      >
        Menu
      </Link>}
      {modules.has('GALLERY') && <Link
        href={`/r/${restaurant.slug}/gallery`}
        className="rounded-md border border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-800 transition hover:border-emerald-800 hover:text-emerald-800"
      >
        Gallery
      </Link>}
      {modules.has('ONLINE_ORDERING') ? (
        <Link
          href={`/r/${restaurant.slug}/order`}
          className="rounded-md border border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-800 transition hover:border-emerald-800 hover:text-emerald-800"
        >
          Order
        </Link>
      ) : null}
      {restaurant.slug === DEMO_RESTAURANT_SLUG ? (
        <Link
          href="/platform-admin/demo-restaurant"
          className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition hover:border-amber-300"
        >
          Demo reset controls
        </Link>
      ) : null}
      <span className="sr-only">{tenantHref}</span>
    </div>
  );
}

function InitializationControls({ restaurant }) {
  const isDemoRestaurant = restaurant.slug === DEMO_RESTAURANT_SLUG;
  const fullyInitialized = restaurant.hasProfile && restaurant.hasSettings;

  if (isDemoRestaurant) {
    return (
      <p className="text-sm leading-6 text-neutral-600">
        Demo Restaurant uses the dedicated reset controls. Existing demo behavior is unchanged.
      </p>
    );
  }

  if (fullyInitialized) {
    return (
      <p className="text-sm font-semibold text-emerald-800">
        Profile/settings initialized. Access depends on the current grants and settings.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="max-w-3xl text-sm leading-6 text-neutral-600">
        Creates basic profile/settings only. Does not create menu, admin users, or activate ordering.
      </p>
      <form action={initializeRestaurantBasics}>
        <input type="hidden" name="restaurantId" value={restaurant.id} />
        <button
          type="submit"
          className="rounded-md bg-[#10241f] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#18362f]"
        >
          Initialize profile/settings
        </button>
      </form>
    </div>
  );
}

async function StarterContentControls({ restaurant }) {
  const isDemoRestaurant = restaurant.slug === DEMO_RESTAURANT_SLUG;
  const fullyInitialized = restaurant.hasProfile && restaurant.hasSettings;
  const starterContentReady = restaurant.hasStarterMenu && restaurant.hasStarterGallery;

  if (isDemoRestaurant) {
    return (
      <p className="text-sm leading-6 text-neutral-600">
        Demo Restaurant starter content is managed through the existing demo data.
      </p>
    );
  }

  if (!fullyInitialized) {
    return (
      <p className="text-sm leading-6 text-amber-900">
        Initialize profile/settings before starter menu/gallery content.
      </p>
    );
  }

  if (restaurant.slug !== DEMO_RESTAURANT_SLUG) {
    const modules = await registryModules(restaurant.id);
    if (!modules.has('MENU') && !modules.has('GALLERY')) {
      return <p>Enable menu or gallery access to add starter content.</p>;
    }
  }

  if (starterContentReady) {
    return (
      <p className="text-sm font-semibold text-emerald-800">
        Starter menu/gallery content is provisioned. Ordering requires separate access.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="max-w-3xl text-sm leading-6 text-neutral-600">
        Creates starter menu/gallery content only. Does not create admin users, ordering setup, billing, or custom domains.
      </p>
      <form action={provisionRestaurantStarterContent}>
        <input type="hidden" name="restaurantId" value={restaurant.id} />
        <button
          type="submit"
          className="rounded-md bg-[#10241f] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#18362f]"
        >
          Provision starter menu/gallery
        </button>
      </form>
    </div>
  );
}

function TenantAdminAccessStatus({ restaurant }) {
  const isInitialized = restaurant.hasProfile && restaurant.hasSettings;

  if (restaurant.slug === DEMO_RESTAURANT_SLUG) {
    return (
      <p className="text-sm leading-6 text-neutral-600">
        Demo Restaurant uses separate administrator accounts.
      </p>
    );
  }

  if (!isInitialized) {
    return (
      <p className="text-sm leading-6 text-amber-900">
        Initialize profile/settings before creating tenant owner access.
      </p>
    );
  }

  if (restaurant.status !== 'ACTIVE') return <p>Access is on hold. Review the agreement under <Link className="underline" href="/platform-admin/quotations">Quotations</Link>.</p>;
  if (restaurant.tenantOwnerCount > 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm font-semibold text-emerald-800">
          Owner account for {restaurant.tenantOwner?.email} is {restaurant.tenantOwner?.isActive ? 'active' : 'inactive'}.
        </p>
        <Link
          href={`/r/${restaurant.slug}/admin/login`}
          className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 transition hover:border-emerald-300"
        >
          Tenant admin login
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-amber-900">
        Ready for first owner setup.
      </p>
      <p className="max-w-3xl text-sm leading-6 text-neutral-600">
        Only the recipient can set the password. Issuing another invitation replaces the previous code.
      </p>
      <form action={createTenantOwnerAccess} className="grid gap-3">
        <input type="hidden" name="restaurantId" value={restaurant.id} />
        <label className="grid gap-1 text-xs font-semibold text-neutral-800">
          Owner email
          <input
            name="email"
            type="email"
            required
            className="rounded-md border border-amber-200 px-3 py-2 text-sm font-normal text-neutral-900 outline-none transition focus:border-emerald-700"
          />
        </label>
        <button
          type="submit"
          className="rounded-md bg-[#10241f] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#18362f]"
        >
          Invite first owner
        </button>
        <button name="mode" value="revoke">Revoke pending owner invitations</button>
      </form>
    </div>
  );
}

function CreateRestaurantForm({ error, created }) {
  return (
    <section className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-normal text-emerald-700">Create tenant anchor</p>
        <h2 className="text-xl font-semibold text-neutral-950">Add a client restaurant record</h2>
        <p className="max-w-3xl text-sm leading-6 text-neutral-600">
          This creates only a Restaurant tenant anchor. It does not provision profile settings, menus, admins, billing,
          domains, or customer-facing tenant routes.
        </p>
      </div>

      {error ? (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {error}
        </p>
      ) : null}

      {created ? (
        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Restaurant tenant anchor created: {created}
        </p>
      ) : null}

      <form action={createClientRestaurant} className="mt-5 grid gap-4 lg:grid-cols-2">
        <label className="grid gap-2 text-sm font-semibold text-neutral-800">
          Name
          <input
            name="name"
            required
            minLength={2}
            placeholder="Example Bistro"
            className="rounded-md border border-neutral-200 px-3 py-2 text-sm font-normal text-neutral-900 outline-none transition focus:border-emerald-700"
          />
        </label>

        <label className="grid gap-2 text-sm font-semibold text-neutral-800">
          Slug
          <input
            name="slug"
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            placeholder="example-bistro"
            className="rounded-md border border-neutral-200 px-3 py-2 font-mono text-sm font-normal text-neutral-900 outline-none transition focus:border-emerald-700"
          />
        </label>

        <label className="grid gap-2 text-sm font-semibold text-neutral-800">
          Status
          <select
            name="status"
            defaultValue="ACTIVE"
            className="rounded-md border border-neutral-200 px-3 py-2 text-sm font-normal text-neutral-900 outline-none transition focus:border-emerald-700"
          >
            <option value="ACTIVE">ACTIVE</option>
            <option value="PAUSED">PAUSED</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </label>

        <label className="grid gap-2 text-sm font-semibold text-neutral-800">
          Type
          <input
            name="type"
            defaultValue="CLIENT"
            placeholder="CLIENT"
            className="rounded-md border border-neutral-200 px-3 py-2 text-sm font-normal text-neutral-900 outline-none transition focus:border-emerald-700"
          />
        </label>

        <label className="grid gap-2 text-sm font-semibold text-neutral-800 lg:col-span-2">
          Notes
          <textarea
            name="notes"
            rows={3}
            placeholder="Internal platform note"
            className="rounded-md border border-neutral-200 px-3 py-2 text-sm font-normal text-neutral-900 outline-none transition focus:border-emerald-700"
          />
        </label>

        <div className="lg:col-span-2">
          <button
            type="submit"
            className="rounded-md bg-[#10241f] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#18362f]"
          >
            Create restaurant tenant anchor
          </button>
        </div>
      </form>
    </section>
  );
}

function RestaurantCard({ restaurant }) {
  return (
    <article className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold text-neutral-950">{restaurant.name}</h2>
            <StatusPill>{restaurant.status}</StatusPill>
            <StatusPill>{restaurant.type}</StatusPill>
          </div>
          <p className="mt-2 font-mono text-sm text-neutral-600">{restaurant.slug}</p>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-neutral-600">
            {restaurant.notes || 'No platform note has been added for this restaurant yet.'}
          </p>
        </div>
        <TenantActionLinks restaurant={restaurant} />
      </div>

      <dl className="mt-5 grid gap-3 border-t border-neutral-100 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-normal text-neutral-500">Restaurant name</dt>
          <dd className="mt-1 text-neutral-900">{restaurant.name}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-normal text-neutral-500">Slug</dt>
          <dd className="mt-1 font-mono text-neutral-900">{restaurant.slug}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-normal text-neutral-500">Created</dt>
          <dd className="mt-1 text-neutral-900">{formatDate(restaurant.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-normal text-neutral-500">Updated</dt>
          <dd className="mt-1 text-neutral-900">{formatDate(restaurant.updatedAt)}</dd>
        </div>
      </dl>

      <section className="mt-5 rounded-lg border border-neutral-100 bg-neutral-50 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-normal text-neutral-500">
              profile/settings status
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <SetupPill ready={restaurant.hasProfile}>
                Profile {restaurant.hasProfile ? 'initialized' : 'missing'}
              </SetupPill>
              <SetupPill ready={restaurant.hasSettings}>
                Settings {restaurant.hasSettings ? 'initialized' : 'missing'}
              </SetupPill>
            </div>
          </div>
          <div className="lg:max-w-md">
            <InitializationControls restaurant={restaurant} />
          </div>
        </div>
      </section>

      <section className="mt-5 rounded-lg border border-neutral-100 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-normal text-neutral-500">
              menu/gallery starter status
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <SetupPill ready={restaurant.hasStarterMenu}>
                Menu {restaurant.hasStarterMenu ? 'provisioned' : 'missing'}
              </SetupPill>
              <SetupPill ready={restaurant.hasStarterGallery}>
                Gallery {restaurant.hasStarterGallery ? 'provisioned' : 'missing'}
              </SetupPill>
            </div>
          </div>
          <div className="lg:max-w-md">
            {restaurant.application ? <Link className="underline" href={'/platform-admin/quotations?lead='+encodeURIComponent(restaurant.application)}>
              Review linked application and agreement
            </Link> : <StarterContentControls restaurant={restaurant} />}
          </div>
        </div>
      </section>

      <section className="mt-5 rounded-lg border border-amber-100 bg-amber-50 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-normal text-amber-800">
              tenant admin access status
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <SetupPill ready={restaurant.tenantOwnerCount > 0}>
                OWNER {restaurant.tenantOwnerCount > 0 ? 'created' : 'missing'}
              </SetupPill>
              <SetupPill ready={restaurant.tenantOwner?.isActive && restaurant.status === 'ACTIVE'}>
                Auth {restaurant.tenantOwner?.isActive && restaurant.status === 'ACTIVE' ? 'ready' : 'pending'}
              </SetupPill>
              <Link className="underline" href="/platform-admin/packages">Review module access</Link>
            </div>
          </div>
          <div className="lg:max-w-md">
            <TenantAdminAccessStatus restaurant={restaurant} />
          </div>
        </div>
      </section>
    </article>
  );
}

function EmptyState() {
  return (
    <section className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-8 text-center shadow-sm">
      <p className="text-lg font-semibold text-amber-950">Demo Restaurant tenant anchor is missing.</p>
      <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-amber-900">
        No restaurants on this page. Check the page number or create a restaurant.
      </p>
    </section>
  );
}

export default async function ClientRestaurantsRegistryPage({ searchParams: pendingSearchParams = {} }) {
  const admin = await getOperator(await cookies());
  if (!admin) redirect('/platform-admin');
  if (admin.role !== 'ADMIN') redirect('/admin/dashboard');
  const searchParams = await pendingSearchParams;
  const page = Math.min(500, Math.max(0, parseInt(searchParams.page, 10) || 0));
  const restaurants = await getClientRestaurants(page);
  const error = typeof searchParams.error === 'string' ? searchParams.error : null;
  const created = typeof searchParams.created === 'string' ? searchParams.created : null;
  const initialized = typeof searchParams.initialized === 'string' ? searchParams.initialized : null;
  const provisioned = typeof searchParams.provisioned === 'string' ? searchParams.provisioned : null;
  const owner = typeof searchParams.owner === 'string' ? searchParams.owner : null;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-emerald-950/10 bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-normal text-emerald-700">Platform restaurant registry</p>
        <h1 className="mt-2 text-3xl font-semibold text-neutral-950">Client Restaurants</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-neutral-600">
          Review restaurant setup, owner access and enabled public pages. <Link className="underline" href="/platform-admin/customers">Review agreement-linked customers and activation</Link>
        </p>
        <p className="mt-4 max-w-3xl rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm leading-6 text-neutral-700">
          Initialize the restaurant profile and settings, then review grants under Packages before adding starter content.
        </p>
      </section>

      <CreateRestaurantForm error={error} created={created} />

      {initialized ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Restaurant profile/settings status updated: {initialized}
        </p>
      ) : null}

      {provisioned ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Restaurant starter content status updated: {provisioned}
        </p>
      ) : null}

      {owner ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Restaurant owner access status updated: {owner}
        </p>
      ) : null}

      <section className="space-y-4">
        {restaurants.length ? (
          restaurants.slice(0, 20).map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} />)
        ) : (
          <EmptyState />
        )}
        <div className="flex gap-5">
          {page > 0 && <Link href={'?page=' + (page - 1)}>Previous restaurants</Link>}
          {restaurants.length > 20 && <Link href={'?page=' + (page + 1)}>Next restaurants</Link>}
        </div>
      </section>
    </div>
  );
}
