import Image from 'next/image';
import {cookies} from 'next/headers';
import {localAmount} from '../../../../lib/locale';
import {mediaPath} from '../../../../lib/branding';
import {mapped} from '../../../../lib/domains';
import {Copy} from '../../../../components/Language';
import { formatAmount } from '../../../../lib/money';
export const dynamic = 'force-dynamic';

import Link from 'next/link';
import { FEATURE_KEYS, isFeatureEnabled } from '../../../../lib/features';
import Section from '../../../../components/Section';
import { prisma } from '../../../../lib/prisma';
import { getTenantContentWhere, getTenantRestaurantContext } from '../tenant-route';

export async function generateMetadata({params}){
 const {restaurant,profile}=await getTenantRestaurantContext(await params);
 const row=await prisma.tenantDomain.findFirst({where:{restaurantId:restaurant.id,canonical:true,state:'ACTIVE'},select:{host:true}});
 const canonical=row&&await mapped(prisma,row.host,restaurant.slug)?'https://'+row.host+'/':process.env.APP_ORIGIN+'/r/'+restaurant.slug;
 return {title:profile.restaurantName,description:profile.description||profile.tagline,alternates:{canonical},icons:profile.faviconUrl?{icon:profile.faviconUrl}:undefined};
}

async function getTenantHomeSummary(context) {
  const [recommendedDishes, galleryPhotosCount, photos] = await Promise.all([
    isFeatureEnabled(context.profile.enabledFeatures, FEATURE_KEYS.MENU) ? prisma.menuItem.findMany({
      where: getTenantContentWhere(context, { recommended: true, isAvailable:true,OR:[{unavailableUntil:null},{unavailableUntil:{lte:new Date()}}] }),
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
      },
      take: 6,
    }) : [],
    isFeatureEnabled(context.profile.enabledFeatures, FEATURE_KEYS.GALLERY) ? prisma.photo.count({
      where: getTenantContentWhere(context),
    }) : 0,
    context.profile.enabledFeatures.includes('GALLERY')?prisma.restaurantMedia.findMany({
      where:{restaurantId:context.restaurant.id,published:true,purpose:'gallery'},take:3,orderBy:[{createdAt:'desc'},{id:'asc'}],select:{id:true,label:true}
    }):[],
  ]);

  return { recommendedDishes, galleryPhotosCount, photos };
}

export default async function TenantHomePage({ params: pendingParams }) {
  const params = await pendingParams;
  const context = await getTenantRestaurantContext(params);
  const { recommendedDishes, galleryPhotosCount, photos } = await getTenantHomeSummary(context);
  const enabled = new Set(context.profile.enabledFeatures);
  const hasMenuContent = recommendedDishes.length > 0;
  const hasGalleryContent = galleryPhotosCount > 0||photos.length>0;
  const lang=(await cookies()).get('language')?.value;
  const basePath = `/r/${context.restaurant.slug}`;

  return (
    <div className="bg-[#f6f0e7] text-textdark">
      <section className="restaurant-hero relative isolate overflow-hidden text-white">
        {context.profile.coverUrl&&<Image src={context.profile.coverUrl} alt="" fill unoptimized priority className="object-cover -z-20"/>}
        <div className="absolute inset-0 bg-black/55 -z-10"/>
        <Section className="py-12 md:py-16">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
            {context.profile.cuisineType}
          </p>
          <h1 className="mt-3 text-white text-5xl font-semibold leading-tight md:text-7xl">
            {context.profile.restaurantName}
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-white/75 md:text-lg">
            {context.profile.tagline}
          </p>
          <div className="mt-6 flex flex-wrap gap-3 text-sm">
            {enabled.has('MENU') && <Link href={`${basePath}/menu`} className="rounded-full bg-white px-5 py-3 font-semibold text-neutral-950">
              <Copy>View menu</Copy>
            </Link>}
            {enabled.has('ONLINE_ORDERING')&&<Link className="rounded-full bg-white px-5 py-3 font-semibold text-neutral-950" href={basePath+'/order'}><Copy>Order Online</Copy></Link>}
            {enabled.has('RESERVATIONS')&&<Link className="rounded-full border px-5 py-3 font-semibold" href={basePath+'/reservations'}><Copy>Reserve</Copy></Link>}
            {enabled.has('GALLERY') && <Link href={`${basePath}/gallery`} className="rounded-full border border-white/25 px-5 py-3 font-semibold text-white">
              <Copy>View gallery</Copy>
            </Link>}
          </div>
        </Section>
      </section>

      <Section className="space-y-8">
        {context.profile.description&&<p className="max-w-3xl text-xl leading-relaxed whitespace-pre-line">{context.profile.description}</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {enabled.has('MENU') && <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold text-secondary"><Copy>Menu</Copy></h2>
            {hasMenuContent ? (
              <ul className="mt-4 space-y-3">
                {recommendedDishes.map((dish) => (
                  <li key={dish.id} className="flex justify-between gap-4 border-b border-neutral-100 pb-3 text-sm">
                    <span className="font-semibold text-neutral-900">{dish.name}</span>
                    <span className="text-neutral-600">{lang==='ar'?localAmount(lang,dish.price,context.profile.currency):formatAmount(dish.price, context.profile.currency)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm leading-6 text-neutral-600"><Copy>See the menu for available dishes.</Copy></p>
            )}
          </div>}

          {enabled.has('GALLERY') && <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold text-secondary"><Copy>Gallery</Copy></h2>
            {hasGalleryContent ? (
              <p className="mt-3 text-sm leading-6 text-neutral-600">
                <Link href={basePath+'/gallery'} className="grid grid-cols-3 gap-2 underline">
                {photos.map(photo=><Image key={photo.id} width={240} height={240} alt={photo.label} className="aspect-square w-full object-cover rounded-xl" src={mediaPath(context.restaurant.slug,photo.id)} unoptimized/>)}
                <span className="col-span-full"><Copy>View gallery</Copy></span></Link>
              </p>
            ) : (
              <p className="mt-3 text-sm leading-6 text-neutral-600"><Copy>Gallery content has not been added yet.</Copy></p>
            )}
          </div>}
        </div>
      </Section>
    </div>
  );
}
