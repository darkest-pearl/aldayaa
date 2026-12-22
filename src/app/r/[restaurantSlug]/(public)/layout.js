import {cookies} from 'next/headers';
import {fonts} from '../../../../lib/branding';
import NoticePreferences from '../../../../components/NoticePreferences';
import Header from '../../../../components/Header';
import Footer from '../../../../components/Footer';
import AnnouncementBanner from '../../../../components/AnnouncementBanner';
import { getActiveAnnouncement } from '../../../../lib/announcement';
import { getTenantRestaurantContext } from '../tenant-route';

export const dynamic = 'force-dynamic';

export default async function TenantPublicLayout({ children, params: pendingParams }) {
  const params = await pendingParams;
  const context = await getTenantRestaurantContext(params);
  const announcement = context.isDemoRestaurant && context.profile.enabledFeatures.includes('ANNOUNCEMENTS') ? await getActiveAnnouncement() : null;
  const announcementData = announcement
    ? {
        id: announcement.id,
        message: announcement.message,
        updatedAt: announcement.updatedAt.toISOString(),
      }
    : null;
  const ar=(await cookies()).get('language')?.value==='ar';
  const bulletin=context.settings.bulletin||{};
  const message=!context.isDemoRestaurant&&context.profile.enabledFeatures.includes('ANNOUNCEMENTS')&&(ar?bulletin.ar:bulletin.en);
  const contact=!context.isDemoRestaurant&&context.profile.enabledFeatures.includes('CONTACT_WHATSAPP')&&/^\+[1-9]\d{7,14}$/.test(bulletin.phone);
  const basePath = `/r/${context.restaurant.slug}`;

  return (
    <div className="restaurant min-h-screen flex flex-col bg-beige text-textdark"
      style={{'--accent':context.profile.primaryColor,'--ink':context.profile.secondaryColor,fontFamily:Object.hasOwn(fonts,context.profile.typography)?fonts[context.profile.typography]:fonts.modern}}>
      {announcementData ? <AnnouncementBanner announcement={announcementData} /> : null}
      {message&&<aside className="bg-emerald-950 p-3 text-center text-white [overflow-wrap:anywhere]">{message}</aside>}
      {contact&&<a className="self-center p-3 underline" rel="noreferrer" href={'https://wa.me/'+bulletin.phone.slice(1)}>{ar?'تواصل عبر واتساب':'Contact us on WhatsApp'}</a>}
      <Header profile={context.profile} basePath={basePath} />
      <main className="flex-1">{children}</main>
      {context.profile.enabledFeatures.some(k=>['ONLINE_ORDERING','RESERVATIONS'].includes(k))&&<NoticePreferences slug={context.restaurant.slug}/>}
      <Footer profile={context.profile} displayHours={context.displayHours} />
    </div>
  );
}
