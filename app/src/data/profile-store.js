// The user's profile on this device (theme, units, home city), stored in the "meta"
// object store under "profile". It will sync with the account in MVP phase 4.
import { defaultProfile, sanitizeProfile, updateProfile } from '../../../shared/profile.ts';

export function createProfileStore({ storage, channel = null }) {
  let profile = defaultProfile();
  const listeners = new Set();
  const emit = () => { for (const fn of listeners) fn(profile); };

  async function load() {
    profile = sanitizeProfile(await storage.getMeta('profile'));
    emit();
  }
  channel?.addEventListener('message', (e) => { if (e.data?.type === 'profile-changed') load(); });

  return {
    get profile() { return profile; },
    init: load,
    /** @param {Partial<{theme: string, units: string, homeCityId: string|null}>} patch */
    async update(patch) {
      const next = updateProfile(profile, patch);
      if (next === profile) return profile;
      await storage.setMeta('profile', next);
      profile = next;
      emit();
      channel?.postMessage({ type: 'profile-changed' });
      return profile;
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** Theme on the page: "system" follows the device; light/dark override it (tokens.css reads data-theme). */
export function applyTheme(theme, root = document.documentElement) {
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  // A copy for the next page load, read synchronously before the map draws (no light-to-dark flash).
  try { localStorage.setItem(THEME_HINT, theme); } catch { /* private mode */ }
}

const THEME_HINT = 'regions:theme';
/** The theme saved by applyTheme on the last visit; the profile in IndexedDB stays the source of truth. */
export function themeHint() {
  try { return localStorage.getItem(THEME_HINT) ?? 'system'; } catch { return 'system'; }
}
