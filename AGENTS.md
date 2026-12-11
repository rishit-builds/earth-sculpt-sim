## Architecture
- Keep real-world location resolution in `src/lib/real-earth-locations.ts` and render location-specific environmental dressing through a reusable React Three Fiber scene component; this preserves existing Explore URLs and the dedicated Dudhsagar scene while avoiding duplicated terrain logic.
- Keep donation and progression writes server-trusted; browser clients must not write values that can award rewards.
- Expose community likes through authenticated per-screenshot summaries, not raw liker identities, so counts remain visible without exposing individual activity.