import { parseCsv, buildRoutes, buildStops, buildShapes, buildTrips } from '../../scripts/gtfs/transform.mjs';

test('parseCsv strips BOM and quotes', () =>
  expect(parseCsv('﻿a,b\n"x, y",2\n')).toEqual([{ a: 'x, y', b: '2' }]));

test('buildRoutes keeps TCAR only, prefixes colors', () => {
  const r = buildRoutes([
    { route_id: 'TCAR:92', route_short_name: 'T2', route_long_name: 'L', route_type: '3', route_color: '008F5B', route_text_color: 'FFFFFF', route_sort_order: '40' },
    { route_id: 'TAE:100', route_short_name: '100', route_type: '3' }]);
  expect(r).toEqual({ 'TCAR:92': { short: 'T2', long: 'L', color: '#008F5B', text: '#FFFFFF', type: 3, sort: 40 } });
});

test('buildRoutes defaults: color #666666, text #FFFFFF, sort 9999', () => {
  const r = buildRoutes([{ route_id: 'TCAR:X', route_short_name: 'X', route_long_name: '', route_type: '3', route_color: '', route_text_color: '' }]);
  expect(r['TCAR:X']).toEqual({ short: 'X', long: '', color: '#666666', text: '#FFFFFF', type: 3, sort: 9999 });
});

const quayRows = [
  { stop_id: 'TCAR:ST:TARTS', stop_name: 'Théâtre des Arts', stop_lat: '49.44', stop_lon: '1.089', location_type: '1', parent_station: '' },
  { stop_id: 'TCAR:TARTT1', stop_name: 'Théâtre des Arts', stop_lat: '49.4403', stop_lon: '1.0891', location_type: '0', parent_station: 'TCAR:ST:TARTS' },
  { stop_id: 'TCAR:TARTT2', stop_name: 'Théâtre des Arts', stop_lat: '49.4404', stop_lon: '1.0891', location_type: '0', parent_station: 'TCAR:ST:TARTS' },
  { stop_id: 'TCAR:SOLO1', stop_name: 'Solo', stop_lat: '49.1', stop_lon: '1.1', location_type: '0', parent_station: '' }];

test('buildStops groups quays under parent station', () => {
  expect(buildStops(quayRows)).toEqual([
    { id: 'TCAR:ST:TARTS', name: 'Théâtre des Arts', lat: 49.44, lon: 1.089, quays: ['TCAR:TARTT1', 'TCAR:TARTT2'] },
    { id: 'TCAR:SOLO1', name: 'Solo', lat: 49.1, lon: 1.1, quays: ['TCAR:SOLO1'] }]);
});

test('buildStops drops stations with no quay and non-TCAR stops', () => {
  const s = buildStops([
    { stop_id: 'TCAR:ST:EMPTY', stop_name: 'Vide', stop_lat: '49', stop_lon: '1', location_type: '1', parent_station: '' },
    { stop_id: 'TAE:Q1', stop_name: 'Elbeuf', stop_lat: '49', stop_lon: '1', location_type: '0', parent_station: '' }]);
  expect(s).toEqual([]);
});

test('buildShapes orders by shape_pt_sequence numerically and rounds to 5 decimals', () => {
  const s = buildShapes([
    { shape_id: 'S', shape_pt_lat: '49.1', shape_pt_lon: '1.123456789', shape_pt_sequence: '10' },
    { shape_id: 'S', shape_pt_lat: '49.2', shape_pt_lon: '1.2', shape_pt_sequence: '2' },
    { shape_id: 'S', shape_pt_lat: '49.0', shape_pt_lon: '1.0', shape_pt_sequence: '1' }], 0);
  expect(s).toEqual({ S: [[1, 49], [1.2, 49.2], [1.12346, 49.1]] });
});

test('buildTrips keeps TCAR trips', () =>
  expect(buildTrips([
    { trip_id: 'TCAR:591', route_id: 'TCAR:92', trip_headsign: 'Mairie - V. Schoelcher', shape_id: 'TCAR:92_R1' },
    { trip_id: 'TAE:1', route_id: 'TAE:100', trip_headsign: 'x', shape_id: 'y' }]))
    .toEqual({ 'TCAR:591': ['TCAR:92', 'Mairie - V. Schoelcher', 'TCAR:92_R1'] }));
