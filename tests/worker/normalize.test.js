import GtfsRealtimeBindings from 'gtfs-realtime-bindings';
import { normalizeVehicles, indexTripUpdates, departuresForStation, normalizeAlerts, stripHtml } from '../../worker/normalize.js';

const { transit_realtime: T } = GtfsRealtimeBindings;
const feed = (entity) => T.FeedMessage.decode(T.FeedMessage.encode(T.FeedMessage.fromObject({ header: { gtfsRealtimeVersion: '2.0' }, entity })).finish());

test('normalizeVehicles maps fields', () => {
  const v = normalizeVehicles({ entity: [{ id: 'VM:TCAR:6411', vehicle: {
    trip: { tripId: 'TCAR:591', routeId: 'TCAR:92' }, position: { latitude: 49.44, longitude: 1.089, bearing: 306 },
    timestamp: '1796751696', stopId: 'TCAR:TARTT2', currentStatus: 'INCOMING_AT', vehicle: { id: 'TCAR:6411' }, occupancyStatus: 'FEW_SEATS_AVAILABLE' } }] });
  expect(v).toEqual([{ id: 'TCAR:6411', tripId: 'TCAR:591', routeId: 'TCAR:92', lat: 49.44, lon: 1.089, bearing: 306,
    ts: 1796751696, occupancy: 'FEW_SEATS_AVAILABLE', stopId: 'TCAR:TARTT2', status: 'INCOMING_AT' }]);
});

test('normalizeVehicles: no trip → null tripId/routeId; no position → dropped', () => {
  const v = normalizeVehicles({ entity: [
    { id: 'A', vehicle: { position: { latitude: 49, longitude: 1 }, timestamp: '10' } },
    { id: 'B', vehicle: { trip: { tripId: 'x' } } }] });
  expect(v).toEqual([{ id: 'A', tripId: null, routeId: null, lat: 49, lon: 1, bearing: null, ts: 10, occupancy: null, stopId: null, status: null }]);
});

const tuFeed = () => feed([
  { id: '1', tripUpdate: { trip: { tripId: 'T1', routeId: 'R' }, stopTimeUpdate: [
    { stopId: 'Q1', arrival: { time: 900 }, departure: { time: 900 } },
    { stopId: 'Q2', arrival: { time: 980 }, departure: { time: 980 } },
    { stopId: 'Q3', arrival: { time: 1500 }, scheduleRelationship: 'SKIPPED' },
    { stopId: 'END', arrival: { time: 1600 } }] } },
  { id: '2', tripUpdate: { trip: { tripId: 'T2', routeId: 'R' }, stopTimeUpdate: [
    { stopId: 'Q1', departure: { time: 2000 } }, { stopId: 'Q2', arrival: { time: 5000 }, departure: { time: 5000 } }] } },
  { id: '3', tripUpdate: { trip: { tripId: 'T3', routeId: 'R', scheduleRelationship: 'CANCELED' }, stopTimeUpdate: [
    { stopId: 'Q1', arrival: { time: 1100 } }] } }]);

test('indexTripUpdates drops SKIPPED stops and CANCELED trips', () => {
  const tus = indexTripUpdates(tuFeed());
  expect(tus.map((t) => t.tripId)).toEqual(['T1', 'T2']);
  expect(tus[0].stops.map((s) => s.stopId)).toEqual(['Q1', 'Q2', 'END']);
  expect(tus[0].stops[2]).toEqual({ stopId: 'END', time: 1600, last: true, hasDeparture: false });
  expect(tus[1].stops[0]).toEqual({ stopId: 'Q1', time: 2000, last: false, hasDeparture: true });
});

const trips = { T1: ['R', 'Tamarelle', 'S'], T2: ['R', 'Boulingrin', 'S'] };

test('departuresForStation filters window and quays, sorts (headsign resolved client-side)', () => {
  const d = departuresForStation(indexTripUpdates(tuFeed()), ['Q1', 'Q2'], 1000);
  expect(d).toEqual([
    { tripId: 'T1', routeId: 'R', time: 980, stopId: 'Q2' },
    { tripId: 'T2', routeId: 'R', time: 2000, stopId: 'Q1' }]);
});

test('departuresForStation excludes terminus arrival (last && !hasDeparture)', () => {
  expect(departuresForStation(indexTripUpdates(tuFeed()), ['END'], 1000)).toEqual([]);
});

test('departuresForStation excludes terminus even when the producer sends a departure there', () => {
  const tus = [{ tripId: 'X', routeId: 'R', stops: [
    { stopId: 'A', time: 1100, last: false, hasDeparture: true },
    { stopId: 'END', time: 1200, last: true, hasDeparture: true }] }];
  expect(departuresForStation(tus, ['END'], 1000)).toEqual([]);
  expect(departuresForStation(tus, ['A'], 1000)).toHaveLength(1);
});

test('departuresForStation caps at max', () => {
  const tus = Array.from({ length: 30 }, (_, i) => ({ tripId: 'X' + i, routeId: 'R', stops: [{ stopId: 'Q', time: 1000 + i, last: false, hasDeparture: true }] }));
  const d = departuresForStation(tus, ['Q'], 1000, { max: 20 });
  expect(d).toHaveLength(20);
});

test('normalizeAlerts keeps only active, picks fr translation', () => {
  const a = normalizeAlerts(feed([
    { id: 'on', alert: { activePeriod: [{ start: 500, end: 2000 }], informedEntity: [{ routeId: 'TCAR:15' }, { stopId: 'TCAR:MARTA4' }],
      cause: 'CONSTRUCTION', effect: 'DETOUR', url: { translation: [{ text: 'https://x', language: 'fr' }] },
      headerText: { translation: [{ text: 'Header en', language: 'en' }, { text: 'Titre', language: 'fr' }] },
      descriptionText: { translation: [{ text: '<p>Déviation</p>', language: 'fr' }] } } },
    { id: 'open', alert: { headerText: { translation: [{ text: 'Sans période' }] } } },
    { id: 'old', alert: { activePeriod: [{ start: 1, end: 10 }], headerText: { translation: [{ text: 'Vieux' }] } } }]), 1000);
  expect(a).toEqual([
    { id: 'on', routes: ['TCAR:15'], stops: ['TCAR:MARTA4'], cause: 'CONSTRUCTION', effect: 'DETOUR', title: 'Titre', text: 'Déviation', url: 'https://x' },
    { id: 'open', routes: [], stops: [], cause: null, effect: null, title: 'Sans période', text: '', url: null }]);
});

test('stripHtml', () =>
  expect(stripHtml('<p><b>Du lundi</b>&nbsp;16</p><ul><li>Travaux &amp; déviation</li></ul><img src="x">'))
    .toBe('Du lundi 16\n• Travaux & déviation'));

test('stripHtml decodes common French entities', () =>
  expect(stripHtml('Arr&ecirc;t d&eacute;plac&eacute; &agrave; l&rsquo;&eacute;cole &laquo;&nbsp;Nord&nbsp;&raquo; &hellip; 2&euro;'))
    .toBe('Arrêt déplacé à l’école « Nord » … 2€'));

test('stripHtml does not throw on out-of-range numeric entities', () =>
  expect(stripHtml('a&#99999999;b&#x110000;c&#233;')).toBe('abcé'));

