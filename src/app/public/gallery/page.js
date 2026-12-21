import {localImage} from '../../../lib/branding';
import {Copy} from '../../../components/Language';
export const dynamic = "force-dynamic";
import Section from '../../../components/Section';
import GalleryClient from '../../../components/GalleryClient';
import { prisma } from '../../../lib/prisma';
import { getDemoRestaurantFilter, withDemoRestaurantWhere } from '../../../lib/restaurants';

export const metadata = { title: 'Gallery | Demo Restaurant' };

async function getGallery() {
  return prisma.galleryCategory.findMany({
    where: withDemoRestaurantWhere(),
    include: {
      photos: {
        where: getDemoRestaurantFilter(),
      },
    },
    orderBy: { name: 'asc' },
  });
}

export default async function GalleryPage() {
  const categories = await getGallery();
  return (
    <Section>
      <div className="mb-5 md:mb-6 text-center">
        <h1 className="text-2xl md:text-3xl font-semibold mb-2"><Copy>Gallery</Copy></h1>
        <p className="text-sm md:text-base text-textdark/70"><Copy>Food, interiors, and vibrant nights at Demo Restaurant.</Copy></p>
      </div>
      <GalleryClient categories={categories.map(c=>({...c,photos:c.photos.filter(photo=>localImage(photo.imageUrl))}))} />
    </Section>
  );
}
