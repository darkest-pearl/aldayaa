import {Copy} from './Language';
import Link from 'next/link';
import { getRestaurantSettings, getDisplayHours } from '../lib/restaurant-settings';
import { FEATURE_KEYS, isFeatureEnabled } from '../lib/features';
import { strings } from '../lib/strings';
import { getRestaurantProfile, toPublicRestaurantProfile } from '../lib/restaurant-profile';

async function fetchSettingsHours() {
  const fallbackHours = {
    weekday: strings.hours.weekday,
    friday: strings.hours.friday,
    saturday: strings.hours.saturday || strings.hours.weekday,
  };

  try {
    const displayHours = getDisplayHours(await getRestaurantSettings());
    if (!displayHours) return fallbackHours;

    return {
      weekday: displayHours.weekday || fallbackHours.weekday,
      friday: displayHours.friday || fallbackHours.friday,
      saturday: displayHours.saturday || fallbackHours.saturday,
    };
  } catch (error) {
    return fallbackHours;
  }
}

export default async function Footer({ profile: profileProp, displayHours: displayHoursProp } = {}) {
  const [hours, loadedProfile] = await Promise.all([
    displayHoursProp ? Promise.resolve(displayHoursProp) : fetchSettingsHours(),
    profileProp ? Promise.resolve(profileProp) : getRestaurantProfile(),
  ]);
  const profile = toPublicRestaurantProfile(loadedProfile);
  const contactWhatsappEnabled = isFeatureEnabled(profile.enabledFeatures, FEATURE_KEYS.CONTACT_WHATSAPP);

  return (
    <footer className="mt-14 border-t border-neutral-200/70 bg-[#f3eadb] text-secondary">
      <div className="site-container py-10 space-y-8">
        <div className={`grid gap-5 ${contactWhatsappEnabled ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
          <div className="rounded-2xl border border-neutral-200/70 bg-white/80 p-5 shadow-soft">
            <p className="text-xs uppercase tracking-[0.2em] text-neutral-500"><Copy>Visit</Copy></p>
            <h3 className="mt-2 text-lg font-semibold"><Copy>Find us</Copy></h3>
            <p className="mt-2 text-sm text-neutral-700 leading-relaxed">{profile.address}</p>
            {profile.googleMapsUrl&&<Link
              href={profile.googleMapsUrl}
              className="mt-3 inline-flex w-fit items-center gap-2 text-sm font-semibold text-primary transition hover:text-secondary"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Copy>View on Google Maps</Copy>
            </Link>}
          </div>

          {contactWhatsappEnabled && profile.whatsappLink && (
          <div className="rounded-2xl border border-neutral-200/70 bg-white/80 p-5 shadow-soft">
            <p className="text-xs uppercase tracking-[0.2em] text-neutral-500"><Copy>Connect</Copy></p>
            <h3 className="mt-2 text-lg font-semibold"><Copy>Stay in touch</Copy></h3>
            <a
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-secondary shadow-soft transition duration-200 ease-gentle hover:-translate-y-0.5 hover:shadow-lifted"
              href={profile.whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp {profile.whatsappNumber}
            </a>
            <div className="mt-4 flex items-center gap-3 text-sm font-semibold text-neutral-800">
              {profile.instagramUrl&&<Link
                href={profile.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-white/70 px-3 py-2 text-primary shadow-soft transition hover:text-secondary hover:shadow-lifted"
              >
                Instagram
              </Link>}
              {profile.facebookUrl&&<Link
                href={profile.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-white/70 px-3 py-2 text-primary shadow-soft transition hover:text-secondary hover:shadow-lifted"
              >
                Facebook
              </Link>}
              {profile.tiktokUrl&&<Link
                href={profile.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-white/70 px-3 py-2 text-primary shadow-soft transition hover:text-secondary hover:shadow-lifted"
              >
                TikTok
              </Link>}
            </div>
          </div>
          )}
          <div className="rounded-2xl border border-neutral-200/70 bg-white/80 p-5 shadow-soft">
            <p className="text-xs uppercase tracking-[0.2em] text-neutral-500"><Copy>Hours</Copy></p>
            <h3 className="mt-2 text-lg font-semibold"><Copy>When we are open</Copy></h3>
            <p className="mt-2 text-sm text-neutral-700">{hours.weekday}</p>
            <p className="text-sm text-neutral-700">{hours.friday}</p>
            {hours.saturday && hours.saturday !== hours.weekday && (
              <p className="text-sm text-neutral-700">{hours.saturday}</p>
            )}
            <div className="mt-4 flex items-center gap-2 text-sm text-neutral-700">

              {profile.linktreeUrl&&<Link
                href={profile.linktreeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary transition hover:text-secondary"
              >
                <Copy>Restaurant links</Copy>
              </Link>}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-3 border-t border-neutral-200/70 pt-4 text-xs text-neutral-600 md:flex-row">
          <p>&copy; {new Date().getFullYear()} {profile.restaurantName}</p>
          <p className="text-neutral-500">{profile.tagline}</p>
        </div>
      </div>
    </footer>
  );
}
