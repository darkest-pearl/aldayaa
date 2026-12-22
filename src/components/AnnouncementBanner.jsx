"use client";

import { useSyncExternalStore, useState } from "react";

const STORAGE_KEY = "announcement:dismissed";

function subscribe(listener){
  window.addEventListener('storage',listener);
  return ()=>window.removeEventListener('storage',listener);
}
function readDismissal(){
  try{return localStorage.getItem(STORAGE_KEY);}catch{return null;}
}

function getAnnouncementKey(announcement) {
  if (!announcement?.id || !announcement?.updatedAt) return null;
  return `${announcement.id}:${announcement.updatedAt}`;
}

export default function AnnouncementBanner({ announcement }) {
  const announcementKey = getAnnouncementKey(announcement);
  const [hidden, setHidden] = useState(null);
  const stored=useSyncExternalStore(subscribe,readDismissal,()=>null);
  const dismissed=announcementKey===hidden||announcementKey===stored;

  if (!announcement?.message || !announcementKey || dismissed) {
    return null;
  }

  const handleClose = () => {
    try {
      localStorage.setItem(STORAGE_KEY, announcementKey);
    } catch (error) {
      console.warn("Unable to persist announcement dismissal", error);
    }
    setHidden(announcementKey);
  };

  return (
    <div className="w-full border-b border-amber-100 bg-amber-50 text-amber-900" role="status" aria-live="polite">
      <div className="site-container flex items-center justify-between gap-4 py-2 text-sm">
        <p className="font-medium">{announcement.message}</p>
        <button
          type="button"
          onClick={handleClose}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-amber-200 bg-amber-100 text-base font-semibold leading-none text-amber-900 transition hover:bg-amber-200"
          aria-label="Dismiss announcement"
        >
          ×
        </button>
      </div>
    </div>
  );
}
