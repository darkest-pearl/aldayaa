import { FEATURE_KEYS, isFeatureEnabled } from '../../../../../lib/features';
export const dynamic = 'force-dynamic';

import { notFound } from 'next/navigation';
import Section from '../../../../../components/Section';
import ReservationForm from '../../../../../components/ReservationForm';
import { getTenantRestaurantContext } from '../../tenant-route';

export const metadata = {
  title: 'Reservations | Restaurant',
};

export default async function TenantReservationsPage({ params: pendingParams }) {
  const params = await pendingParams;
  const context = await getTenantRestaurantContext(params, 'RESERVATIONS');
  if (!isFeatureEnabled(context.profile.enabledFeatures, FEATURE_KEYS.RESERVATIONS)) notFound();

  if (context.restaurant.status === 'ARCHIVED') {
    notFound();
  }

  return (
    <Section>
      <ReservationForm
        restaurantSlug={context.restaurant.slug}
        restaurantName={context.profile.restaurantName}
        whatsappNumber={context.profile.enabledFeatures.includes('CONTACT_WHATSAPP')?context.profile.whatsappNumber:''}
        whatsappLink={context.profile.enabledFeatures.includes('CONTACT_WHATSAPP')?context.profile.whatsappLink:''}
        showCancellation={true}
      />
    </Section>
  );
}
