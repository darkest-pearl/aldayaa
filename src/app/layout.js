import {cookies} from 'next/headers';
import {LanguageProvider} from '../components/Language';
export const dynamic = 'force-dynamic';
import "./globals.css";
import { getRestaurantProfile } from '../lib/restaurant-profile';

/**
 * Application-wide metadata for the Next.js app.
 * @returns {Promise<{ title: string; description: string }>} Metadata with profile fallbacks.
 */
export async function generateMetadata() {
  const profile = await getRestaurantProfile();
  return {
    title: profile.restaurantName,
    description: profile.tagline,
  };
}

/**
 * Root layout wrapper that applies shared document structure and styling.
 * @param {{ children: React.ReactNode }} props - Layout children to render.
 * @returns {JSX.Element} HTML document scaffold for all pages.
 */
export default async function RootLayout({ children }) {
  const lang=(await cookies()).get('language')?.value==='ar'?'ar':'en';
  return (
    <html lang={lang} dir={lang==='ar'?'rtl':'ltr'}>
      <body className="bg-beige text-textdark font-sans antialiased">
        <LanguageProvider lang={lang}>{children}</LanguageProvider>
      </body>
    </html>
  );
}
