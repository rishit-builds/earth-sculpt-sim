import { describe, it, expect } from "vitest";
import { DISCOVER_LOCATIONS } from "@/lib/discover-locations";
import { DISCOVER_LOCATION_PROFILES, REAL_EARTH_LOCATIONS, getLocationSeed } from "@/lib/real-earth-locations";
import { toCsv } from "@/lib/admin/admin-data";
import {
  buildWatertightPrintMesh,
  createBinarySTL,
  decodeTerrariumPixel,
  parseCoordinatePair,
  WORLD_PRINT_DEFAULTS,
} from "@/lib/location-printing";

describe("Discover location profiles", () => {
  it("provides a matching Explore profile for every Discover card", () => {
    for (const location of DISCOVER_LOCATIONS) {
      const profile = DISCOVER_LOCATION_PROFILES[location.id];
      expect(profile, `${location.id} should resolve to an Explore profile`).toBeDefined();
      expect(profile?.name).toBe(location.name);
      expect(profile?.lat).toBe(location.lat);
      expect(profile?.lng).toBe(location.lng);
      expect(profile?.detailCategory).toBe(location.category === "trending" ? "landmark" : location.category);
    }
  });

  it("gives every location its own deterministic terrain seed", () => {
    const seeds = DISCOVER_LOCATIONS.map((l) => getLocationSeed(DISCOVER_LOCATION_PROFILES[l.id]!));
    // All locations resolve a positive seed...
    for (const s of seeds) expect(s).toBeGreaterThan(0);
    // ...and no two share one, so every card renders distinct terrain.
    expect(new Set(seeds).size).toBe(seeds.length);
    // The seed is reproducible: same location, same seed.
    const taj = DISCOVER_LOCATION_PROFILES.taj!;
    expect(getLocationSeed(taj)).toBe(getLocationSeed(taj));
  });

  it("keeps the dedicated Dudhsagar biome and legacy Real Earth profiles", () => {
    expect(DISCOVER_LOCATION_PROFILES.dudhsagar?.biomeBase).toBe("dudhsagar");
    expect(REAL_EARTH_LOCATIONS.himalayas?.name).toBe("Himalayas");
    expect(REAL_EARTH_LOCATIONS.grandcanyon?.name).toBe("Grand Canyon");
  });
});

describe("CSV exports", () => {
  it("keeps user-controlled formula strings inert while preserving numeric values", () => {
    expect(toCsv([{
      equals: "=1+1",
      plus: "+1+1",
      minus: "-cmd",
      at: "@SUM",
      spaced: " \t=2+2",
      amount: -42,
    }])).toBe(
      `equals,plus,minus,at,spaced,amount\n"'=1+1","'+1+1","'-cmd","'@SUM","' \t=2+2","-42"`,
    );
  });
});

describe("world location printing", () => {
  it("uses the brief's capture and print defaults", () => {
    expect(WORLD_PRINT_DEFAULTS).toEqual({
      captureWidthKm: 5,
      resolution: 200,
      printWidthMm: 120,
      verticalExaggeration: 1,
      baseThicknessMm: 3,
    });
  });

  it("accepts valid latitude/longitude pairs and rejects out-of-range values", () => {
    expect(parseCoordinatePair("27.9881, 86.9250")).toEqual({ lat: 27.9881, lon: 86.925 });
    expect(parseCoordinatePair("91, 0")).toBeNull();
    expect(parseCoordinatePair("27.9, west")).toBeNull();
  });

  it("decodes Terrarium RGB elevation values in meters", () => {
    expect(decodeTerrariumPixel(128, 0, 0)).toBe(0);
    expect(decodeTerrariumPixel(128, 1, 128)).toBeCloseTo(1.5);
  });

  it("builds a closed solid with the expected triangle count and binary STL length", () => {
    const grid = {
      resolution: 3,
      elevations: new Float32Array([10, 11, 12, 12, 14, 16, 11, 13, 15]),
      captureWidthKm: 5,
      center: { lat: 0, lon: 0 },
      minElevationMeters: 10,
      maxElevationMeters: 16,
    };
    const mesh = buildWatertightPrintMesh(grid, {
      printWidthMm: 120,
      verticalExaggeration: 1,
      baseThicknessMm: 3,
    });
    expect(mesh.triangleCount).toBe(4 * 2 * 2 + 8 * 2);

    const edgeCounts = new Map<string, number>();
    const pointKey = (offset: number) => [0, 1, 2]
      .map((axis) => mesh.vertices[offset + axis].toFixed(5))
      .join(",");
    for (let index = 0; index < mesh.vertices.length; index += 9) {
      const points = [pointKey(index), pointKey(index + 3), pointKey(index + 6)];
      for (const [a, b] of [[points[0], points[1]], [points[1], points[2]], [points[2], points[0]]]) {
        const edge = [a, b].sort().join("|");
        edgeCounts.set(edge, (edgeCounts.get(edge) ?? 0) + 1);
      }
    }
    expect([...edgeCounts.values()].every((count) => count === 2)).toBe(true);

    const stl = createBinarySTL(mesh, "Sample Ridge");
    expect(stl.byteLength).toBe(84 + mesh.triangleCount * 50);
    expect(new DataView(stl).getUint32(80, true)).toBe(mesh.triangleCount);
    expect(new TextDecoder().decode(new Uint8Array(stl, 0, 35))).toContain("Terra Explorer World Terrain");
  });
});
