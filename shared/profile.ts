// The user's profile: settings that follow them across devices once accounts exist.
// Per-device view state (map or globe, dots and names on/off) is not part of it:
// it stays in the browser's own storage, because it can differ per screen.
import type { Profile, Theme, Units, Timestamp } from './types.ts';

export const THEMES: readonly Theme[] = ['system', 'light', 'dark'];
export const UNITS: readonly Units[] = ['km', 'mi'];

export const defaultProfile = (): Profile => ({ theme: 'system', units: 'km', homeCityId: null, homeCityLabel: null, updatedAt: null });

/** Any stored or imported value -> a valid profile. Unknown fields are dropped, bad values fall back to defaults. */
export function sanitizeProfile(input: unknown): Profile {
  const p = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof Profile, unknown>>;
  const d = defaultProfile();
  return {
    theme: THEMES.includes(p.theme as Theme) ? (p.theme as Theme) : d.theme,
    units: UNITS.includes(p.units as Units) ? (p.units as Units) : d.units,
    homeCityId: typeof p.homeCityId === 'string' && p.homeCityId ? p.homeCityId : null,
    homeCityLabel: typeof p.homeCityId === 'string' && p.homeCityId && typeof p.homeCityLabel === 'string' ? p.homeCityLabel.slice(0, 200) : null,
    updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : null,
  };
}

/** Apply a change made by the user. Returns the same object when nothing changed. */
export function updateProfile(profile: Profile, patch: Partial<Omit<Profile, 'updatedAt'>>, at: Timestamp = new Date().toISOString()): Profile {
  const next = sanitizeProfile({ ...profile, ...patch });
  const same = next.theme === profile.theme && next.units === profile.units
    && next.homeCityId === profile.homeCityId && next.homeCityLabel === profile.homeCityLabel;
  return same ? profile : { ...next, updatedAt: at };
}
