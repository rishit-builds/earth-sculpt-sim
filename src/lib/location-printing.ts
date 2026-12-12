export const WORLD_PRINT_DEFAULTS = {
  captureWidthKm: 5,
  resolution: 200,
  printWidthMm: 120,
  verticalExaggeration: 1,
  baseThicknessMm: 3,
} as const;

export interface CoordinatePair {
  lat: number;
  lon: number;
}

export interface ElevationGrid {
  resolution: number;
  elevations: Float32Array;
  captureWidthKm: number;
  center: CoordinatePair;
  minElevationMeters: number;
  maxElevationMeters: number;
}

export interface PrintMeshOptions {
  printWidthMm: number;
  verticalExaggeration: number;
  baseThicknessMm: number;
}

export interface PrintMesh {
  vertices: Float32Array;
  triangleCount: number;
  printWidthMm: number;
  baseThicknessMm: number;
  reliefHeightMm: number;
}

export function parseCoordinatePair(value: string): CoordinatePair | null {
  const parts = value.trim().split(/[\s,;]+/).filter(Boolean);
  if (parts.length !== 2) return null;
  const lat = Number(parts[0]);
  const lon = Number(parts[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

export function decodeTerrariumPixel(red: number, green: number, blue: number): number {
  return red * 256 + green + blue / 256 - 32768;
}

export function getTerrariumZoom(latitude: number, captureWidthKm: number, resolution: number): number {
  const groundMetersPerPixel = (captureWidthKm * 1000) / Math.max(1, resolution - 1);
  const latitudeScale = Math.max(0.01, Math.cos((latitude * Math.PI) / 180));
  const zoom = Math.round(Math.log2((156543.03392 * latitudeScale) / groundMetersPerPixel));
  return Math.max(1, Math.min(15, zoom));
}

export function buildWatertightPrintMesh(grid: ElevationGrid, options: PrintMeshOptions): PrintMesh {
  const { resolution, elevations } = grid;
  const { printWidthMm, verticalExaggeration, baseThicknessMm } = options;
  if (!Number.isInteger(resolution) || resolution < 2 || elevations.length !== resolution * resolution) {
    throw new Error("Elevation grid must contain at least 2 × 2 samples.");
  }
  if (![printWidthMm, verticalExaggeration, baseThicknessMm].every(Number.isFinite)
    || printWidthMm <= 0 || verticalExaggeration <= 0 || baseThicknessMm <= 0) {
    throw new Error("Print dimensions must be positive finite values.");
  }

  let minElevation = Infinity;
  let maxElevation = -Infinity;
  for (const elevation of elevations) {
    if (!Number.isFinite(elevation)) throw new Error("Elevation grid contains an invalid sample.");
    minElevation = Math.min(minElevation, elevation);
    maxElevation = Math.max(maxElevation, elevation);
  }

  const cells = resolution - 1;
  const triangleCount = 4 * cells * cells + 8 * cells;
  const vertices = new Float32Array(triangleCount * 9);
  const half = printWidthMm / 2;
  const step = printWidthMm / cells;
  const metersToMillimeters = printWidthMm / (grid.captureWidthKm * 1000);
  if (!Number.isFinite(metersToMillimeters) || metersToMillimeters <= 0) {
    throw new Error("Capture width must be greater than zero.");
  }
  const top = (row: number, column: number): [number, number, number] => {
    const elevation = elevations[row * resolution + column];
    return [
      -half + column * step,
      (elevation - minElevation) * metersToMillimeters * verticalExaggeration,
      -half + row * step,
    ];
  };
  const bottom = (row: number, column: number): [number, number, number] => {
    const point = top(row, column);
    return [point[0], -baseThicknessMm, point[2]];
  };

  let cursor = 0;
  const triangle = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    for (const point of [a, b, c]) {
      vertices[cursor++] = point[0];
      vertices[cursor++] = point[1];
      vertices[cursor++] = point[2];
    }
  };

  // Top surface faces point upward; the base faces point downward.
  for (let row = 0; row < cells; row++) {
    for (let column = 0; column < cells; column++) {
      const a = top(row, column);
      const b = top(row + 1, column);
      const c = top(row, column + 1);
      const d = top(row + 1, column + 1);
      triangle(a, b, c);
      triangle(c, b, d);

      const ba = bottom(row, column);
      const bb = bottom(row + 1, column);
      const bc = bottom(row, column + 1);
      const bd = bottom(row + 1, column + 1);
      triangle(ba, bc, bb);
      triangle(bc, bd, bb);
    }
  }

  // North and south walls.
  for (let column = 0; column < cells; column++) {
    const northA = top(0, column);
    const northB = top(0, column + 1);
    const northBottomA = bottom(0, column);
    const northBottomB = bottom(0, column + 1);
    triangle(northA, northB, northBottomA);
    triangle(northB, northBottomB, northBottomA);

    const southA = top(cells, column);
    const southB = top(cells, column + 1);
    const southBottomA = bottom(cells, column);
    const southBottomB = bottom(cells, column + 1);
    triangle(southA, southBottomA, southB);
    triangle(southB, southBottomA, southBottomB);
  }

  // West and east walls.
  for (let row = 0; row < cells; row++) {
    const westA = top(row, 0);
    const westB = top(row + 1, 0);
    const westBottomA = bottom(row, 0);
    const westBottomB = bottom(row + 1, 0);
    triangle(westA, westBottomA, westB);
    triangle(westB, westBottomA, westBottomB);

    const eastA = top(row, cells);
    const eastB = top(row + 1, cells);
    const eastBottomA = bottom(row, cells);
    const eastBottomB = bottom(row + 1, cells);
    triangle(eastA, eastB, eastBottomA);
    triangle(eastB, eastBottomB, eastBottomA);
  }

  return {
    vertices,
    triangleCount,
    printWidthMm,
    baseThicknessMm,
    reliefHeightMm: (maxElevation - minElevation) * metersToMillimeters * verticalExaggeration,
  };
}

export function createBinarySTL(mesh: PrintMesh, label: string): ArrayBuffer {
  const buffer = new ArrayBuffer(84 + mesh.triangleCount * 50);
  const view = new DataView(buffer);
  const header = `Terra Explorer World Terrain — ${label}`;
  for (let index = 0; index < 80; index++) {
    view.setUint8(index, index < header.length ? header.charCodeAt(index) & 0xff : 0);
  }
  view.setUint32(80, mesh.triangleCount, true);

  let offset = 84;
  for (let index = 0; index < mesh.vertices.length; index += 9) {
    const ax = mesh.vertices[index];
    const ay = mesh.vertices[index + 1];
    const az = mesh.vertices[index + 2];
    const abx = mesh.vertices[index + 3] - ax;
    const aby = mesh.vertices[index + 4] - ay;
    const abz = mesh.vertices[index + 5] - az;
    const acx = mesh.vertices[index + 6] - ax;
    const acy = mesh.vertices[index + 7] - ay;
    const acz = mesh.vertices[index + 8] - az;
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    for (const value of [nx, ny, nz, ...mesh.vertices.subarray(index, index + 9)]) {
      view.setFloat32(offset, value, true);
      offset += 4;
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return buffer;
}

export function downloadBinarySTL(buffer: ArrayBuffer, filename: string): void {
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/octet-stream" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}