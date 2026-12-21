import {demoModules} from '../../../lib/entitlements';
import {getRestaurantProfile,toPublicRestaurantProfile} from '../../../lib/restaurant-profile';
export const metadata = {
  title: 'Reservations | Demo Restaurant',
};

import Section from "../../../components/Section";
import ReservationForm from "../../../components/ReservationForm";

export default async function ReservationsPage() {
  const profile=toPublicRestaurantProfile(await getRestaurantProfile());
  const contact=(await demoModules()).has('CONTACT_WHATSAPP');
  return (
    <Section>
      <ReservationForm restaurantName={profile.restaurantName} whatsappLink={contact?profile.whatsappLink:''} whatsappNumber={contact?profile.whatsappNumber:''}/>
    </Section>
  );
}
