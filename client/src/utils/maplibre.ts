import type { StyleSpecification } from 'maplibre-gl';
// MapLibre looks for its worker next to its own bundle, which Vite moves;
// point it at the real file so tiles and terrain decode
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

export type MapLibreModule = typeof import('maplibre-gl');

let loading: Promise<MapLibreModule> | null = null;

/** Lazy-loads MapLibre (JS + CSS) once, with its worker wired up */
export const loadMapLibre = (): Promise<MapLibreModule> => {
  if (!loading) {
    loading = (async () => {
      const ml = await import('maplibre-gl');
      await import('maplibre-gl/dist/maplibre-gl.css');
      ml.setWorkerUrl(maplibreWorkerUrl);
      return ml;
    })();
  }
  return loading;
};

/** Plain OpenStreetMap raster style */
export const osmRasterStyle = (): StyleSpecification => ({
  version: 8,
  sources: {
    base: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'base', type: 'raster', source: 'base' }],
});
