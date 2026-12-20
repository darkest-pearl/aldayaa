import { demoModules } from '../../lib/entitlements';
import { notFound } from 'next/navigation';
import Header from "../../components/Header";
import Footer from "../../components/Footer";
import AnnouncementBanner from "../../components/AnnouncementBanner";
import { getActiveAnnouncement } from "../../lib/announcement";
import { getRestaurantProfile, toPublicRestaurantProfile } from "../../lib/restaurant-profile";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }) {
  const modules = await demoModules();
  if (!modules.has('WEBSITE')) notFound();
  const [announcement, profileRecord] = await Promise.all([
    modules.has('ANNOUNCEMENTS') ? getActiveAnnouncement() : null,
    getRestaurantProfile(),
  ]);
  const profile = { ...toPublicRestaurantProfile(profileRecord), enabledFeatures: [...modules] };
  const announcementData = announcement
    ? {
        id: announcement.id,
        message: announcement.message,
        updatedAt: announcement.updatedAt.toISOString(),
      }
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-beige text-textdark">
      {announcementData ? <AnnouncementBanner announcement={announcementData} /> : null}
      <Header profile={profile} />
      <main className="flex-1">{children}</main>
      <Footer profile={profile} />
    </div>
  );
}
