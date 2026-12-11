# Global Location Search, Printable Terrain, and JARVIS Framing

## Goal
Add a location-based, printable terrain workflow from the uploaded brief and keep the JARVIS reconstruction visible in short or narrow viewports, without redesigning existing controls or changing existing terrain, export, route, or admin behavior.

## Work
1. Add an additive “3D Print World Location” toolbar action and side panel. Search Photon after a 300 ms pause, show up to five readable places, and accept direct `lat, lon` coordinates.
2. Let users choose the capture width, grid resolution, print width, vertical exaggeration, and base thickness. Fetch the necessary AWS Terrarium tiles, decode elevations, and resample them into the chosen grid with loading, cancellation, and clear failure states.
3. Generate a dedicated terrain preview from the same sampled grid used for export: top surface, four closed walls, and a flat base with consistent outward winding. Export a named binary STL from the browser.
4. Adjust JARVIS camera framing from its actual canvas dimensions so the full model remains visible at 950×639 and desktop sizes, without changing saved model scale or settings.
5. Add focused tests for coordinate parsing, Terrarium elevation decoding, mesh closure/triangle counts, and STL header/size; verify search, tile loading, preview, download, and both viewport sizes in the running app.

## Technical details
- Keep location-printing math in small pure utilities; keep Photon and tile fetching in a dedicated client utility; use the current Three.js and shadcn controls without new packages or backend changes.
- Preserve the existing Freeform terrain and STL exporter unchanged. The new flow is separate and additive, with the brief’s defaults: 5 km area, 200×200 grid, 120 mm print width, 1× exaggeration, and 3 mm base.
- Give Photon and OpenStreetMap attribution in the new panel; do not persist provider data or alter existing saved records.
