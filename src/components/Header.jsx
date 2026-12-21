"use client";
import {Copy} from './Language';
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { FEATURE_KEYS, isFeatureEnabled } from '../lib/features';
import { strings } from '../lib/strings';
import { gentleEase } from '../lib/easings';

const navLinks = [
  { path: '', label: 'Home' },
  { path: '/menu', label: 'Menu', featureKey: FEATURE_KEYS.MENU },
  { path: '/reservations', label: 'Reservations', featureKey: FEATURE_KEYS.RESERVATIONS },
  { path: '/order', label: 'Order Online', featureKey: FEATURE_KEYS.ONLINE_ORDERING },
  { path: '/gallery', label: 'Gallery', featureKey: FEATURE_KEYS.GALLERY },
  { path: '/about', label: 'About' },
  { path: '/contact', label: 'Contact', featureKey: FEATURE_KEYS.CONTACT_WHATSAPP },
];

export default function Header({ profile = {}, basePath = '/public' }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const restaurantName = profile.restaurantName || strings.restaurantName;
  const tagline = profile.tagline || strings.tagline;
  const logoUrl = profile.logoUrl || '/images/food-mezze.jpg';
  const visibleNavLinks = navLinks
    .filter((link) => basePath === '/public' || ['', '/menu', '/order', '/gallery'].includes(link.path))
    .filter((link) => !link.featureKey || isFeatureEnabled(profile.enabledFeatures, link.featureKey))
    .map((link) => ({
      ...link,
      href: `${basePath}${link.path}`,
    }));
  const reservationsEnabled = isFeatureEnabled(profile.enabledFeatures, FEATURE_KEYS.RESERVATIONS);

  const toggleMenu = () => setIsMenuOpen((prev) => !prev);
  const closeMenu = () => setIsMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 border-b border-neutral-200/70 bg-beige/85 backdrop-blur-xl shadow-soft">
      <div className="site-container py-3">
        <div className="flex items-center justify-between gap-4">
          <Link href={basePath} className="flex items-center gap-3 rounded-2xl px-2 py-1 transition hover:bg-white/60">
            <Image unoptimized width={48} height={48}
              src={logoUrl}
              alt={restaurantName}
              className="h-12 w-12 rounded-full border border-white/60 object-cover shadow-sm"
            />
            <div className="leading-tight">
              <p className="text-base md:text-lg font-semibold text-secondary">{restaurantName}</p>
              <p className="text-xs md:text-sm text-neutral-700">{tagline}</p>
            </div>
          </Link>
          
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-neutral-700">
            {visibleNavLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="transition hover:text-secondary"
              >
                <Copy>{link.label}</Copy>
              </Link>
            ))}
            {reservationsEnabled && (
              <Link
                href={`${basePath}/reservations`}
                className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-secondary shadow-soft transition duration-200 ease-gentle hover:-translate-y-0.5 hover:shadow-lifted"
              >
                <Copy>Reserve</Copy>
              </Link>
            )}
          </nav>

          <button
            type="button"
            onClick={toggleMenu}
            className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-full border border-neutral-200 bg-white/80 text-secondary shadow-soft transition duration-200 ease-gentle hover:-translate-y-0.5 hover:shadow-lifted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            aria-label="Toggle navigation menu"
            aria-expanded={isMenuOpen}
          >
            <span className="sr-only"><Copy>Menu</Copy></span>
            <span className="relative block h-5 w-6">
              <motion.span
                animate={isMenuOpen ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeInOut' }}
                className="absolute left-0 top-0 h-0.5 w-full rounded-full bg-secondary"
              />
              <motion.span
                animate={isMenuOpen ? { opacity: 0 } : { opacity: 1 }}
                transition={{ duration: 0.15 }}
                className="absolute left-0 top-2 h-0.5 w-full rounded-full bg-secondary"
              />
              <motion.span
                animate={isMenuOpen ? { rotate: -45, y: -6 } : { rotate: 0, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeInOut' }}
                className="absolute left-0 bottom-0 h-0.5 w-full rounded-full bg-secondary"
              />
            </span>
          </button>
        </div>
      </div>

        <AnimatePresence>
        {isMenuOpen && (
          <>
            <motion.button
              type="button"
              aria-label="Close menu"
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
              onClick={closeMenu}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: 'linear' }}
            />

            <motion.nav
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.25, ease: gentleEase }}
              className="fixed inset-x-3 top-2 z-50 overflow-hidden rounded-b-3xl border border-neutral-200/80 bg-beige/95 shadow-lifted backdrop-blur-xl"
            >
              <div className="site-container py-4">
                <div className="flex items-center justify-between pb-2">
                  <div className="leading-tight">
                    <p className="text-sm font-semibold text-secondary">{restaurantName}</p>
                    <p className="text-xs text-neutral-600">{tagline}</p>
                  </div>
                  <button
                    type="button"
                    onClick={closeMenu}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white/80 text-secondary shadow-soft transition hover:-translate-y-0.5 hover:shadow-md"
                    aria-label="Close menu"
                  >
                    ×
                  </button>
                </div>
                <div className="flex flex-col divide-y divide-neutral-200/70 text-sm font-medium text-secondary/80">
                  {visibleNavLinks.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={closeMenu}
                      className="flex items-center justify-between py-3 transition hover:text-secondary"
                    >
                      <span><Copy>{link.label}</Copy></span>
                      <span className="text-xs text-neutral-500">→</span>
                    </Link>
                  ))}
                </div>
                {reservationsEnabled && (
                <div className="pt-4">
                  <Link
                    href={`${basePath}/reservations`}
                    onClick={closeMenu}
                    className="flex items-center justify-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-secondary shadow-soft transition duration-200 ease-gentle hover:-translate-y-0.5 hover:shadow-lifted"
                  >
                    <Copy>Reserve a table</Copy>
                  </Link>
                </div>
                )}
              </div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>
    </header>
  );
}
