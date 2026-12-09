# Malibu photographed skies

| File | Source | Licence |
|---|---|---|
| `public/hdr/malibu-overcast-sky.webp` | [Kloofendal Overcast (Pure Sky)](https://polyhaven.com/a/kloofendal_overcast_puresky) by Greg Zaal, Poly Haven | CC0 1.0 |
| `public/hdr/malibu-clear-sky.webp` | [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest, Poly Haven | CC0 1.0 |
| `public/hdr/malibu-night-sky.webp` | [Qwantani Night (Pure Sky)](https://polyhaven.com/a/qwantani_night_puresky) by Greg Zaal and Jarod Guest, Poly Haven | CC0 1.0 |

The visible sky uses near-lossless 4K daytime and 3K nighttime equirectangular images. Rainline stores the source radiance on a logarithmic curve and decodes it in the sky shader. The 2K daytime HDRs in ASSETS.md continue to provide environment lighting.

Download each 4K HDR source and run `node tools/bake-sky-photo.ts <source.hdr> <target.webp>` with `cwebp` available. Pass `3072` as the third argument for the night sky.
