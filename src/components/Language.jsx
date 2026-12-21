'use client';
import { createContext, useContext } from 'react';
import { translate } from '../lib/locale';
const Language = createContext('en');
export function useLanguage() {
  return useContext(Language);
}
export function Copy({ children }) {
  return translate(useLanguage(), children);
}
export function LanguageProvider({ lang, children }) {
  const to = lang === 'ar' ? 'en' : 'ar';
  return (
    <Language.Provider value={lang}>
      <a href="#content-start" className="skip-link">
        {lang === 'ar' ? 'انتقل إلى المحتوى' : 'Skip to content'}
      </a>
      <button
        type="button"
        ref={(el) => {
          if (el) el.dataset.ready = 'true';
        }}
        lang={to}
        className="language print:hidden"
        onClick={() => {
          document.cookie =
            'language=' +
            to +
            '; Path=/; SameSite=Lax; Max-Age=31536000' +
            (location.protocol === 'https:' ? '; Secure' : '');
          location.reload();
        }}
      >
        {to === 'ar' ? 'العربية' : 'English'}
      </button>
      <div id="content-start" tabIndex={-1}>
        {children}
      </div>
    </Language.Provider>
  );
}
