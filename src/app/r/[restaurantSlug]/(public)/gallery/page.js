import {Copy} from '../../../../../components/Language';
import {localImage,mediaPath} from '../../../../../lib/branding';
import { FEATURE_KEYS, isFeatureEnabled } from '../../../../../lib/features';
import { notFound } from 'next/navigation';
export const dynamic = 'force-dynamic';

import Section from '../../../../../components/Section';
import GalleryClient from '../../../../../components/GalleryClient';
import { prisma } from '../../../../../lib/prisma';
import {
  getTenantContentWhere,
  getTenantRelationWhere,
  getTenantRestaurantContext,
} from '../../tenant-route';

export const metadata = { title: 'Gallery | Restaurant' };

async function getTenantGallery(context) {
  return prisma.galleryCategory.findMany({
    where: getTenantContentWhere(context),
    include: {
      photos: {
        where: getTenantRelationWhere(context),
      },
    },
    orderBy: { name: 'asc' },
  });
}

export default async function TenantGalleryPage({ params: pendingParams }) {
  const params = await pendingParams;
  const context = await getTenantRestaurantContext(params, 'GALLERY');
  if (!isFeatureEnabled(context.profile.enabledFeatures, FEATURE_KEYS.GALLERY)) notFound();
  const categories = await getTenantGallery(context);
  const uploaded=await prisma.restaurantMedia.findMany({where:{restaurantId:context.restaurant.id,published:true,purpose:'gallery'},orderBy:{createdAt:'desc'},take:60,select:{id:true,label:true}});
  for(const category of categories)category.photos=category.photos.filter(p=>localImage(p.imageUrl));
  if(uploaded.length)categories.unshift({id:'uploads',name:'Restaurant',photos:uploaded.map(p=>({id:p.id,title:p.label,imageUrl:mediaPath(context.restaurant.slug,p.id)}))});
  const hasPhotos = categories.some((category) => category.photos.length > 0);

  return (
    <Section>
      <div className="mb-5 md:mb-6 text-center">
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">
          {context.profile.restaurantName}
        </p>
        <h1 className="text-2xl md:text-3xl font-semibold mb-2"><Copy>Gallery</Copy></h1>
        <p className="text-sm md:text-base text-textdark/70">
          {hasPhotos ? 'Browse this restaurant gallery.' : 'Gallery content has not been added yet.'}
        </p>
      </div>

      {hasPhotos ? (
        <GalleryClient categories={categories} />
      ) : (
        <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50 p-8 text-center">
          <p className="text-lg font-semibold text-amber-950"><Copy>Gallery content has not been added yet.</Copy></p>
          <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-amber-900">
            <Copy>Please check back for new photos.</Copy>
          </p>
        </div>
      )}
    </Section>
  );
}
