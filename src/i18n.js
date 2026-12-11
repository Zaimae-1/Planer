import { useSyncExternalStore } from 'react';
import { timeZone } from '../shared/dates.js';

let language = 'id';
try {
  if (localStorage.getItem('planer-language') === 'en') language = 'en';
} catch {
  // The session language can still be used when browser storage is blocked.
}
const listeners = new Set();
document.documentElement.lang = language;

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, () => language);
}

export function setLanguage(value) {
  if (value !== 'id' && value !== 'en') return;
  if (language === value) return;
  language = value;
  try {
    localStorage.setItem('planer-language', value);
  } catch {
    // The server keeps the preference for the signed-in account.
  }
  document.documentElement.lang = value;
  listeners.forEach((listener) => listener());
}

export function t(indonesian, english) {
  return language === 'en' ? english : indonesian;
}

export function formatDate(date, options) {
  return new Intl.DateTimeFormat(t('id-ID', 'en-GB'), { timeZone, ...options }).format(date);
}
