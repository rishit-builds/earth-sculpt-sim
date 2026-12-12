import {
  decodeTerrariumPixel,
  getTerrariumZoom,
  type CoordinatePair,
  type ElevationGrid,
} from "@/lib/location-printing";

export interface PhotonPlace {
  label: string;
  context: string;
  lat: number;
  lon: number;
}

interface PhotonFeature {
  geometry?: { coordinates?: unknown };
  properties?: Record<string, unknown>;
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

export async function searchPhotonPlaces(query: string, signal: AbortSignal): Promise<PhotonPlace[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "5");
  url.searchParams.set("lang", "en");
  const response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Place search is temporarily unavailable.");
  const payload = (await response.json()) as PhotonResponse;
  return (payload.features ?? []).flatMap((feature) => {
    const coordinates = feature.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) return [];
    const lon = coordinates[0];
    const lat = coordinates[1];
    const properties = feature.properties ?? {};
    if (typeof lon !== "number" || typeof lat !== "number" || !Number.isFinite(lon) || !Number.isFinite(lat)) return [];
    const name = [properties.name, properties.city, properties.town, properties.village]
      .find((item) => typeof item === "string" && item.trim());
    const label = typeof name === "string" ? name.trim() : "Unnamed place";
    const context = [properties.state, properties.country]
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim())
      .filter((item, index, list) => item !== label && list.indexOf(item) === index)
      .join(", ");
    return [{ label, context, lat, lon }];
  });
}

interface TileImage {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

const MAX_MERCATOR_LAT = 85.05112878;
const TILE_SIZE = 256;

function tileXForLon(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * 2 ** zoom;
}

function tileYForLat(lat: number, zoom: number): number {
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
  const radians = (clampedLat * Math.PI) / 180;
  return ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * 2 ** zoom;
}

async function loadTile(zoom: number, x: number, y: number, signal: AbortSignal): Promise<TileImage> {
  const response = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${x}/${y}.png`, { signal });
  if (!response.ok) throw new Error("Elevation data could not be loaded for this area.");
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    bitmap.close();
    throw new Error("Your browser could not decode the elevation tiles.");
  }
  context.drawImage(bitmap, 0, 0);
  const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
  bitmap.close();
  return { pixels, width: canvas.width, height: canvas.height };
}

export async function fetchTerrariumElevationGrid(
  center: CoordinatePair,
  captureWidthKm: number,
  resolution: number,
  signal: AbortSignal,
): Promise<ElevationGrid> {
  if (!Number.isFinite(captureWidthKm) || captureWidthKm <= 0) throw new Error("Choose a capture width greater than zero.");
  if (!Number.isInteger(resolution) || resolution < 2 || resolution > 200) throw new Error("Grid resolution must be between 2 and 200.");

  const zoom = getTerrariumZoom(center.lat, captureWidthKm, resolution);
  const worldPixelCount = 2 ** zoom * TILE_SIZE;
  const elevations = new Float32Array(resolution * resolution);
  const samplePixels: { x: number; y: number }[] = [];
  const requiredTiles = new Set<string>();
  const cosLatitude = Math.max(0.01, Math.cos((center.lat * Math.PI) / 180));
  const captureMeters = captureWidthKm * 1000;

  for (let row = 0; row < resolution; row++) {
    const northMeters = captureMeters / 2 - (row / (resolution - 1)) * captureMeters;
    const lat = center.lat + northMeters / 110574;
    for (let column = 0; column < resolution; column++) {
      const eastMeters = -captureMeters / 2 + (column / (resolution - 1)) * captureMeters;
      const lon = center.lon + eastMeters / (111320 * cosLatitude);
      const pixelX = Math.max(0, Math.min(worldPixelCount - 1, tileXForLon(lon, zoom) * TILE_SIZE));
      const pixelY = Math.max(0, Math.min(worldPixelCount - 1, tileYForLat(lat, zoom) * TILE_SIZE));
      const x0 = Math.floor(pixelX);
      const y0 = Math.floor(pixelY);
      const x1 = Math.min(worldPixelCount - 1, x0 + 1);
      const y1 = Math.min(worldPixelCount - 1, y0 + 1);
      samplePixels.push({ x: pixelX, y: pixelY });
      for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
        requiredTiles.add(`${Math.floor(px / TILE_SIZE)}/${Math.floor(py / TILE_SIZE)}`);
      }
    }
  }

  const tiles = new Map<string, TileImage>();
  await Promise.all([...requiredTiles].map(async (key) => {
    const [x, y] = key.split("/").map(Number);
    const image = await loadTile(zoom, x, y, signal);
    tiles.set(key, image);
  }));

  const samplePixel = (globalX: number, globalY: number): number => {
    const safeX = Math.max(0, Math.min(worldPixelCount - 1, globalX));
    const safeY = Math.max(0, Math.min(worldPixelCount - 1, globalY));
    const tileX = Math.floor(safeX / TILE_SIZE);
    const tileY = Math.floor(safeY / TILE_SIZE);
    const tile = tiles.get(`${tileX}/${tileY}`);
    if (!tile) throw new Error("Elevation tile coverage was incomplete. Try a smaller area.");
    const px = Math.max(0, Math.min(tile.width - 1, Math.floor(safeX - tileX * TILE_SIZE)));
    const py = Math.max(0, Math.min(tile.height - 1, Math.floor(safeY - tileY * TILE_SIZE)));
    const offset = (py * tile.width + px) * 4;
    return decodeTerrariumPixel(tile.pixels[offset], tile.pixels[offset + 1], tile.pixels[offset + 2]);
  };

  let minElevationMeters = Infinity;
  let maxElevationMeters = -Infinity;
  samplePixels.forEach(({ x, y }, index) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const upper = samplePixel(x0, y0) * (1 - tx) + samplePixel(x0 + 1, y0) * tx;
    const lower = samplePixel(x0, y0 + 1) * (1 - tx) + samplePixel(x0 + 1, y0 + 1) * tx;
    const elevation = upper * (1 - ty) + lower * ty;
    elevations[index] = elevation;
    minElevationMeters = Math.min(minElevationMeters, elevation);
    maxElevationMeters = Math.max(maxElevationMeters, elevation);
  });

  return {
    resolution,
    elevations,
    captureWidthKm,
    center,
    minElevationMeters,
    maxElevationMeters,
  };
}