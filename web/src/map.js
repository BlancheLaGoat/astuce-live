import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(workerUrl);

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const EMPTY = { type: 'FeatureCollection', features: [] };

function routeLines({ routes, shapes, trips }) {
  const shapeRoute = new Map();
  for (const [routeId, , shapeId] of Object.values(trips)) if (shapeId && !shapeRoute.has(shapeId)) shapeRoute.set(shapeId, routeId);
  const features = [];
  for (const [shapeId, routeId] of shapeRoute) {
    const coords = shapes[shapeId];
    const route = routes[routeId];
    if (!coords || coords.length < 2 || !route) continue;
    features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords },
      properties: { color: route.color, sort: -route.sort } });
  }
  return { type: 'FeatureCollection', features };
}

const stopPoints = (stops) => ({ type: 'FeatureCollection', features: stops.map((s) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: { id: s.id, name: s.name } })) });

export function createMap(container, data, { onStopClick, onVehicleClick }) {
  const map = new maplibregl.Map({
    container, style: STYLE, center: [1.0993, 49.4431], zoom: 14, pitch: 50, maxPitch: 70, attributionControl: { compact: true },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
  map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: true }), 'top-right');
  const popup = new maplibregl.Popup({ closeButton: false, offset: 12, maxWidth: '260px' });

  return new Promise((resolve) => map.on('load', () => {
    if (!map.getStyle().layers.some((l) => l.type === 'fill-extrusion')) {
      map.addLayer({ id: 'buildings-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
        paint: { 'fill-extrusion-color': '#ddd', 'fill-extrusion-height': ['get', 'render_height'], 'fill-extrusion-base': ['get', 'render_min_height'], 'fill-extrusion-opacity': 0.8 } });
    }
    map.addSource('route-lines', { type: 'geojson', data: routeLines(data) });
    map.addLayer({ id: 'route-lines', type: 'line', source: 'route-lines', layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'sort'] },
      paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 4], 'line-opacity': 0.5 } });
    map.addSource('stops', { type: 'geojson', data: stopPoints(data.stops) });
    map.addLayer({ id: 'stops', type: 'circle', source: 'stops', minzoom: 15,
      paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#333', 'circle-stroke-width': 1.5 } });
    map.addLayer({ id: 'stop-names', type: 'symbol', source: 'stops', minzoom: 16.5,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true },
      paint: { 'text-color': '#333', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
    map.addSource('vehicles', { type: 'geojson', data: EMPTY });
    map.addLayer({ id: 'vehicles', type: 'circle', source: 'vehicles',
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 4, 15, 9], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-pitch-alignment': 'map' } });
    map.addLayer({ id: 'vehicle-labels', type: 'symbol', source: 'vehicles', minzoom: 13,
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 9, 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': '#fff' } });

    const pointer = (layer) => {
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
    };
    pointer('vehicles'); pointer('stops');
    map.on('click', (e) => {
      const hit = map.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ['vehicles', 'stops'] });
      const v = hit.find((f) => f.layer.id === 'vehicles');
      if (v) return onVehicleClick(v.properties.id, v.geometry.coordinates);
      const s = hit.find((f) => f.layer.id === 'stops');
      if (s) return onStopClick(s.properties.id);
      popup.remove();
    });

    resolve({
      map,
      setVehicles: (fc) => map.getSource('vehicles').setData(fc),
      flyTo: (lngLat) => map.flyTo({ center: lngLat, zoom: Math.max(map.getZoom(), 16) }),
      showPopup: (lngLat, node) => popup.setLngLat(lngLat).setDOMContent(node).addTo(map),
      movePopup: (lngLat) => popup.isOpen() && popup.setLngLat(lngLat),
      closePopup: () => popup.remove(),
      popupOpen: () => popup.isOpen(),
    });
  }));
}
