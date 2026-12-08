const OCCUPANCY = {
  EMPTY: 'Vide',
  MANY_SEATS_AVAILABLE: 'Nombreuses places assises',
  FEW_SEATS_AVAILABLE: 'Peu de places assises',
  STANDING_ROOM_ONLY: 'Places debout uniquement',
  CRUSHED_STANDING_ROOM_ONLY: 'Très chargé',
  FULL: 'Complet',
  NOT_ACCEPTING_PASSENGERS: 'Ne prend pas de voyageurs',
};

export function minutesUntil(timeS, nowMs) {
  const s = timeS - nowMs / 1000;
  return s < 60 ? 'proche' : `${Math.floor(s / 60)} min`;
}

export const occupancyLabel = (code) => OCCUPANCY[code] ?? null;

export function ageLabel(tsS, nowMs) {
  const s = Math.max(0, Math.round(nowMs / 1000 - tsS));
  return s < 60 ? `il y a ${s} s` : `il y a ${Math.floor(s / 60)} min`;
}

export const isStale = (fetchedAtMs, nowMs) => nowMs - fetchedAtMs > 120_000;

/** Age reference of an API response: the older of the Worker fetch time and the feed's own timestamp. */
export const dataTimeMs = ({ fetchedAt, feedTs }) => (feedTs ? Math.min(fetchedAt, feedTs * 1000) : fetchedAt);
