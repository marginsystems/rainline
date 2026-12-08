# Assets

Every file under `public/` and every image under `blender/` and `docs/` is listed here with its source and licence. `test/assets.test.ts` fails when a file under `public/` has no row.

Shipped files are CC0 (public domain), CC BY 4.0 with the credit below, SIL Open Font License 1.1, or made for this project. Nothing in this repository is Splice, Mixamo or any other licence that forbids redistributing the file.

## Private assets

The game hosted at https://rainline.openwebarcade.com plays sounds licensed from Splice. The private `marginsystems/rainline-assets` repository holds the original sounds. The game loads them from the git-ignored `public/local/` folder when it is present. See the README for setup.

## Licences

| Licence | Text |
|---|---|
| CC0 1.0 | [licenses/CC0-1.0.txt](licenses/CC0-1.0.txt) |
| CC BY 4.0 | [licenses/CC-BY-4.0.txt](licenses/CC-BY-4.0.txt) |
| MIT (the code, and the files made for this project) | [LICENSE](LICENSE) |

## Pedestrian mesh

The two heads in `src/world/open-world/pedestrian-head-data.ts` use the realistic male mesh from [Blender Studio and community contributors, Human Base Meshes v1.4.1](https://www.blender.org/download/demo-files/), CC0 1.0. `blender/build_pedestrian_head.py` crops, decimates, and quantizes the geometry. Run it in background mode with the bundle's `human_base_meshes_bundle.blend` loaded. The clothing mesh, skinning, and shader are authored for Rainline.

## Fonts

| File | Source | Changes | Licence |
|---|---|---|---|
| `src/styles/fonts/barlow-condensed-600.woff2` | [Barlow, Jeremy Tribby](https://github.com/jpt/barlow), Latin WOFF2 from Google Fonts | None | [SIL OFL 1.1](public/fonts/barlow-ofl.txt) |
| `src/styles/fonts/barlow-condensed-800.woff2` | [Barlow, Jeremy Tribby](https://github.com/jpt/barlow), Latin WOFF2 from Google Fonts | None | [SIL OFL 1.1](public/fonts/barlow-ofl.txt) |
| `public/fonts/barlow-ofl.txt` | [The Barlow Project Authors](https://github.com/google/fonts/blob/main/ofl/barlowcondensed/OFL.txt) | None | SIL OFL 1.1 |

## Models

| File | Source | Changes | Licence |
|---|---|---|---|
| `public/models/scenery/mountain-road.glb` | [Mountain road](https://sketchfab.com/3d-models/mountain-road-5a7164248a244671953ebde24a7a876b) by Metazeon | Reduced mesh and texture resolution for the hillside backdrop. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/beacon-reef.glb` | [Rock, reef, small island and beacon ver2.0](https://sketchfab.com/3d-models/rock-reef-small-island-and-beacon-ver20-06149d03fbd84d22b05106e20dd7f24b) by Metazeon | Reduced mesh and textures for the offshore reef. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/brno-saucer.glb` | [Ufo Crashste Brno](https://sketchfab.com/3d-models/ufo-crashste-brno-2c2c9220513d425789991a002d918c26) by 3dhdscan | Reduced the scan and made the surface opaque for the sculpture lot. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/night-building.glb` | [Modern Night Building (Game-ready)](https://sketchfab.com/3d-models/modern-night-building-game-ready-b43db251a478413b987f15daa37b44b5) by Ishxxn | Resized and compressed textures, retained the window emission map. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/abandoned-building.glb` | [Abadoned Building \| Lowpoly](https://sketchfab.com/3d-models/abadoned-building-lowpoly-3b2e12886d00454e8d93e9a4d9419194) by Frid.blend (Fridqeir) | Reduced mesh and compressed textures. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/brick-shop.glb` | [Brick Shop Building \| Lowpoly](https://sketchfab.com/3d-models/brick-shop-building-lowpoly-548d4a0e62b54efcab4483fb6d0c3611) by Frid.blend (Fridqeir) | Compressed textures and centred the storefront. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/pine.glb` | [Pine trees pack (lowpoly, game ready, LODs)](https://sketchfab.com/3d-models/pine-trees-pack-lowpoly-game-ready-lods-e1e9c07b8e2e445c943fec660beefba2) by LOLIPOP | Selected one pine at LOD2, removed wind-data vertex colours and resized bark and foliage maps. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/ponderosa-mature.glb` | [Pine Forest at Sunset](https://sketchfab.com/3d-models/pine-forest-at-sunset-bef89be6b189456095db79107045d726) by Jagobo | Extracted and rooted a parent tree, simplified branches and foliage cards, and resized textures. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/ponderosa-young.glb` | [Pine Forest at Sunset](https://sketchfab.com/3d-models/pine-forest-at-sunset-bef89be6b189456095db79107045d726) by Jagobo | Extracted and rooted a young tree, simplified branches and foliage cards, and resized textures. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/ponderosa-seedling.glb` | [Pine Forest at Sunset](https://sketchfab.com/3d-models/pine-forest-at-sunset-bef89be6b189456095db79107045d726) by Jagobo | Extracted and rooted a seedling, simplified branches and foliage cards, and resized textures. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/register.glb` | [Low Poly Cash Register](https://sketchfab.com/3d-models/low-poly-cash-register-f3a551c2c9be419493830b60f01f617f) by Ellis Fossett | Reduced mesh and textures for the market counter. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/traffic/compact.glb` | [VAZ Lada Vesta GFL](https://sketchfab.com/3d-models/vaz-lada-vesta-gfl-a63acb2e5f2b409a924b4c8e88581214) by Nieve5677 | Removed badge and plate detailing, reduced mesh and combined finishes into vertex colours. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/cone.glb` | [Street Asset Pack](https://sketchfab.com/3d-models/street-asset-pack-f3eb47d02e2e4ab290e66752fa354b48) by vmatthew | Extracted the cone, reduced mesh and textures. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/hydrant.glb` | [Street Asset Pack](https://sketchfab.com/3d-models/street-asset-pack-f3eb47d02e2e4ab290e66752fa354b48) by vmatthew | Extracted the hydrant, reduced mesh and textures. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/refuse-bin.glb` | [Street Asset Pack](https://sketchfab.com/3d-models/street-asset-pack-f3eb47d02e2e4ab290e66752fa354b48) by vmatthew | Extracted the refuse bin, reduced mesh and textures. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/delivery-box.glb` | [Street Asset Pack](https://sketchfab.com/3d-models/street-asset-pack-f3eb47d02e2e4ab290e66752fa354b48) by vmatthew | Extracted the delivery box, reduced mesh and textures. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/scenery/boulder-a.glb` | [Namaqualand Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02) by Greg Zaal and Rico Cilliers, Poly Haven | `blender/bake_scan.py`: decimated to 3000 triangles, Cycles-baked normals from the scan and ambient occlusion into 1K WebP colour | CC0 1.0 |
| `public/models/scenery/boulder-a-shadow.png` | Baked from [Namaqualand Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02), Poly Haven | `blender/bake_scan.py`: Cycles ambient-occlusion ground shadow, 256 px alpha | CC0 1.0 |
| `public/models/scenery/boulder-b.glb` | [Namaqualand Boulder 04](https://polyhaven.com/a/namaqualand_boulder_04) by Jenelle van Heerden, Poly Haven | `blender/bake_scan.py`: decimated to 3200 triangles, Cycles-baked normals from the scan and ambient occlusion into 1K WebP colour | CC0 1.0 |
| `public/models/scenery/boulder-b-shadow.png` | Baked from [Namaqualand Boulder 04](https://polyhaven.com/a/namaqualand_boulder_04), Poly Haven | `blender/bake_scan.py`: Cycles ambient-occlusion ground shadow, 256 px alpha | CC0 1.0 |
| `public/models/scenery/boulder-c.glb` | [Namaqualand Boulder 05](https://polyhaven.com/a/namaqualand_boulder_05) by Jenelle van Heerden and Dario Barresi, Poly Haven | `blender/bake_scan.py`: decimated to 1800 triangles, Cycles-baked normals from the scan and ambient occlusion into 1K WebP colour | CC0 1.0 |
| `public/models/scenery/boulder-c-shadow.png` | Baked from [Namaqualand Boulder 05](https://polyhaven.com/a/namaqualand_boulder_05), Poly Haven | `blender/bake_scan.py`: Cycles ambient-occlusion ground shadow, 256 px alpha | CC0 1.0 |
| `public/models/scenery/pole-a.glb` | [Modular Electricity Poles](https://polyhaven.com/a/modular_electricity_poles) by James Ray Cock, Poly Haven | `blender/pack_scan.py`: preset_01 (transformer) assembly joined, decimated to 4500 triangles, 1K WebP | CC0 1.0 |
| `public/models/scenery/pole-b.glb` | [Modular Electricity Poles](https://polyhaven.com/a/modular_electricity_poles) by James Ray Cock, Poly Haven | `blender/pack_scan.py`: preset_03 assembly joined, decimated to 4500 triangles, 1K WebP | CC0 1.0 |
| `public/models/scenery/driftwood-a.glb` | [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02) by Jenelle van Heerden and Rico Cilliers, Poly Haven | `blender/bake_scan.py`: decimated to 2600 triangles, Cycles-baked normals from the scan and ambient occlusion into 1K WebP colour | CC0 1.0 |
| `public/models/scenery/driftwood-a-shadow.png` | Baked from [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02), Poly Haven | `blender/bake_scan.py`: Cycles ambient-occlusion ground shadow, 256 px alpha | CC0 1.0 |
| `public/models/scenery/cobbles-a.glb` | [Sand Rocks Small 01](https://polyhaven.com/a/sand_rocks_small_01) by Rob Tuytel and Rico Cilliers, Poly Haven | `blender/bake_scan.py`: decimated to 3600 triangles, Cycles-baked normals from the scan and ambient occlusion into 1K WebP colour | CC0 1.0 |
| `public/models/scenery/shore-rock-a.glb` | [Coast Land Rocks 02](https://polyhaven.com/a/coast_land_rocks_02) by Rob Tuytel and Rico Cilliers, Poly Haven | `blender/bake_scan.py`: decimated to 4200 triangles, Cycles-baked normals from the scan and ambient occlusion into 1K WebP colour | CC0 1.0 |
| `public/models/scenery/bush-a.glb` | [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush) by James Ray Cock and Jenelle van Heerden, Poly Haven | `blender/split_scan.py`: variant a split out, centred on its base, alpha map folded into the colour for cutout leaves, 13151 triangles, 1K WebP | CC0 1.0 |
| `public/models/scenery/bush-a-shadow.png` | Baked from [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush), Poly Haven | `blender/split_scan.py`: Cycles ambient-occlusion ground shadow, 256 px alpha | CC0 1.0 |
| `public/models/scenery/bush-b.glb` | [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush) by James Ray Cock and Jenelle van Heerden, Poly Haven | `blender/split_scan.py`: variant b split out, centred on its base, alpha map folded into the colour for cutout leaves, 6287 triangles, 1K WebP | CC0 1.0 |
| `public/models/scenery/bush-b-shadow.png` | Baked from [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush), Poly Haven | `blender/split_scan.py`: Cycles ambient-occlusion ground shadow, 256 px alpha | CC0 1.0 |
| `public/models/scenery/bush-c.glb` | [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush) by James Ray Cock and Jenelle van Heerden, Poly Haven | `blender/split_scan.py`: variant c split out, centred on its base, alpha map folded into the colour for cutout leaves, 4204 triangles, 1K WebP | CC0 1.0 |
| `public/models/scenery/bush-c-shadow.png` | Baked from [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush), Poly Haven | `blender/split_scan.py`: Cycles ambient-occlusion ground shadow, 256 px alpha | CC0 1.0 |
| `public/models/scenery/bush-d.glb` | [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush) by James Ray Cock and Jenelle van Heerden, Poly Haven | `blender/split_scan.py`: variant d split out, centred on its base, alpha map folded into the colour for cutout leaves, 2684 triangles, 1K WebP | CC0 1.0 |
| `public/models/scenery/bush-d-shadow.png` | Baked from [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush), Poly Haven | `blender/split_scan.py`: Cycles ambient-occlusion ground shadow, 256 px alpha | CC0 1.0 |
| `public/models/scenery/scrub-a.glb` | [Searsia burchellii](https://polyhaven.com/a/searsia_burchellii) by James Ray Cock and Jenelle van Heerden, Poly Haven | `blender/thin_scan.py`: large bush split out, alpha folded into the colour, 8% of leaf islands kept and grown to keep cover, wood and twigs decimated, 22397 triangles, 2K WebP | CC0 1.0 |
| `public/models/scenery/scrub-a-shadow.png` | Baked from [Searsia burchellii](https://polyhaven.com/a/searsia_burchellii), Poly Haven | `blender/thin_scan.py`: Cycles ambient-occlusion ground shadow from the full scan, 256 px alpha | CC0 1.0 |
| `public/models/scenery/scrub-b.glb` | [Searsia burchellii](https://polyhaven.com/a/searsia_burchellii) by James Ray Cock and Jenelle van Heerden, Poly Haven | `blender/thin_scan.py`: medium bush split out, alpha folded into the colour, 14% of leaf islands kept and grown to keep cover, wood and twigs decimated, 19022 triangles, 2K WebP | CC0 1.0 |
| `public/models/scenery/scrub-b-shadow.png` | Baked from [Searsia burchellii](https://polyhaven.com/a/searsia_burchellii), Poly Haven | `blender/thin_scan.py`: Cycles ambient-occlusion ground shadow from the full scan, 256 px alpha | CC0 1.0 |
| `public/models/scenery/scrub-c.glb` | [Searsia burchellii](https://polyhaven.com/a/searsia_burchellii) by James Ray Cock and Jenelle van Heerden, Poly Haven | `blender/thin_scan.py`: small bush split out, alpha folded into the colour, 40% of leaf islands kept and grown to keep cover, wood and twigs decimated, 7040 triangles, 2K WebP | CC0 1.0 |
| `public/models/scenery/scrub-c-shadow.png` | Baked from [Searsia burchellii](https://polyhaven.com/a/searsia_burchellii), Poly Haven | `blender/thin_scan.py`: Cycles ambient-occlusion ground shadow from the full scan, 256 px alpha | CC0 1.0 |
| `public/models/car.glb` | Generated by `blender/build_car.py` | | Own work, MIT |
| `public/models/car.features.json` | Generated by `blender/build_car.py` | | Own work, MIT |
| `public/models/coast-rocks.glb` | [Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01) by Kless Gyzen, Poly Haven | Three scans reduced to at most 540 triangles each, normalized for instancing with shared 1K maps | CC0 1.0 |
| `public/models/malibu-small-tree.glb` | [Tree Small 02](https://polyhaven.com/a/tree_small_02) by Rico Cilliers, Poly Haven | Bark and branches reduced in Blender, Cycles-baked 512px atlas of connected leaf sprigs, two alpha-cut crown LODs below 900 triangles per tree | CC0 1.0 |
| `public/models/malibu-island-tree.glb` | [Island Tree 01](https://polyhaven.com/a/island_tree_01) by Rico Cilliers and Rob Tuytel, Poly Haven | As above | CC0 1.0 |
| `public/models/traffic/sedan.glb` | [Fairheaven LT '80](https://sketchfab.com/3d-models/e2678da920cc4be68dbc193727919ffb) by Daniel Zhabotinsky | Badges and plates removed, meshes joined and reduced, textures reduced, glass and paint recoloured in the game | CC BY 4.0 |
| `public/models/traffic/wagon.glb` | [Fairheaven SW '84](https://sketchfab.com/3d-models/aa0becb6e854422596cac6b21bf79787) by Daniel Zhabotinsky | As above | CC BY 4.0 |
| `public/models/traffic/police.glb` | [Fairheaven LT '80 Cop Cruiser](https://sketchfab.com/3d-models/61766c1e6e1e4b2b803c174f33433a74) by Daniel Zhabotinsky | As above | CC BY 4.0 |
| `public/models/traffic/hatch.glb` | [Kiri '86](https://sketchfab.com/3d-models/5c17c582ef9549798f694b660feea42a) by Daniel Zhabotinsky | As above | CC BY 4.0 |
| `public/models/traffic/pickup.glb` | [Doutrive '78](https://sketchfab.com/3d-models/30700a84311c4bea9ef722f0773ce92a) by Daniel Zhabotinsky | As above | CC BY 4.0 |
| `public/models/traffic/taxi.glb` | [Canyon '75 Taxi](https://sketchfab.com/3d-models/9e8f92a215784f3d8aaaaeab1bef54c4) by Daniel Zhabotinsky | As above | CC BY 4.0 |
| `public/models/traffic/van.glb` | [Shvan '92](https://sketchfab.com/3d-models/09d718c9cf72401b8534d265a06a803f) by Daniel Zhabotinsky | As above | CC BY 4.0 |
| `public/models/traffic/ambulance.glb` | [Shvan '92 Ambulance](https://sketchfab.com/3d-models/2856dd3c61f940909dced9a5c0379484) by Daniel Zhabotinsky | As above | CC BY 4.0 |
| `public/models/traffic/truck.glb` | [LCT 3000 '95](https://sketchfab.com/3d-models/663a0953c038434a918cb85725c88ffa) by Daniel Zhabotinsky | As above | CC BY 4.0 |
| `public/models/traffic/bus.glb` | [Generic Town Bus](https://sketchfab.com/3d-models/14fe03d792914d51b6c6250b393c44fd) by own.guest | Meshes joined and reduced, flat colours moved to vertex colours | CC BY 4.0 |
| `public/models/rider/motorcycle.glb` | [Low-Poly Motorcycle # 2](https://sketchfab.com/3d-models/9e79295e99654e2a9fa930b5139a7d84) by Sidra (Sidramax) | One of the two bikes kept, parts joined into body, fork and wheels, resized | CC BY 4.0 |
| `public/models/rider/shiba.glb` | [Animated Dog - Shiba Inu](https://sketchfab.com/3d-models/9abfce885a834399b2c3ccaed51cd474) by quander | Only the sitting clip kept, renamed Ride | CC BY 4.0 |

The traffic cars are fictional makes. The game uses no real car brand, logo or livery.

Rebuild the Malibu trees with the Poly Haven 1K Blender files and their included texture folders. Rename each Blender file to `source.blend` in its own download directory, then run `blender -b --disable-autoexec source.blend --python blender/build_town_tree.py -- tree_small_02 public/models/malibu-small-tree.glb`. Use `island_tree_01` as the asset name and `public/models/malibu-island-tree.glb` as the destination for the second tree. Cycles bakes the leaf clusters onto the alpha atlas. The moving sun, storm light, and game shadows render in WebGL.

## Textures and light

| File | Source | Changes | Licence |
|---|---|---|---|
| `public/hdr/dusk_1k.hdr` | [Kloppenheim 02 (Pure Sky)](https://polyhaven.com/a/kloppenheim_02_puresky), Poly Haven | 1k | CC0 1.0 |
| `public/hdr/autumn_road_1k.hdr` | [Autumn Road](https://polyhaven.com/a/autumn_road), Sergej Majboroda via Poly Haven | 1k vehicle environment fallback | CC0 1.0 |
| `public/hdr/city_night_1k.hdr` | [Modern Buildings Night](https://polyhaven.com/a/modern_buildings_night), Poly Haven | 1k | CC0 1.0 |
| `public/textures/asphalt_diff.jpg` | [Asphalt 04](https://polyhaven.com/a/asphalt_04), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/asphalt_diff.ktx2` | [Asphalt 04](https://polyhaven.com/a/asphalt_04), Poly Haven | ETC1S q210 with lower-left origin and full mip chain | CC0 1.0 |
| `public/textures/asphalt_nor_gl.jpg` | [Asphalt 04](https://polyhaven.com/a/asphalt_04), Poly Haven | Re-encoded as JPEG quality 90 | CC0 1.0 |
| `public/textures/asphalt_nor_gl.ktx2` | [Asphalt 04](https://polyhaven.com/a/asphalt_04), Poly Haven | ETC1S q210 with lower-left origin and full mip chain | CC0 1.0 |
| `public/textures/asphalt_rough.jpg` | [Asphalt 04](https://polyhaven.com/a/asphalt_04), Sergej Majboroda and Jenelle van Heerden, Poly Haven | 1K packed displacement (R) and roughness (G/B), JPEG quality 90 with full chroma resolution | CC0 1.0 |
| `public/textures/asphalt_rough.ktx2` | [Asphalt 04](https://polyhaven.com/a/asphalt_04), Sergej Majboroda and Jenelle van Heerden, Poly Haven | ETC1S q210 with lower-left origin and full mip chain | CC0 1.0 |
| `public/textures/bark_diff.jpg` | [Pine Bark](https://polyhaven.com/a/pine_bark), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/bark_nor_gl.jpg` | [Pine Bark](https://polyhaven.com/a/pine_bark), Poly Haven | Re-encoded as JPEG quality 90 | CC0 1.0 |
| `public/textures/beach_sand_diff.jpg` | [Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01) by Rob Tuytel, Poly Haven | 1K diffuse map | CC0 1.0 |
| `public/textures/beach_sand_nor_gl.jpg` | [Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01) by Rob Tuytel, Poly Haven | 1K OpenGL normal map | CC0 1.0 |
| `public/textures/beach_sand_rough.jpg` | [Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01) by Rob Tuytel, Poly Haven | 1K roughness map | CC0 1.0 |
| `public/textures/sidewalk_diff.jpg` | [Concrete Floor 03](https://polyhaven.com/a/concrete_floor_03), Matterfield and Rob Tuytel for Poly Haven | 1024 px sRGB albedo, neutral colour balance, resampled and JPEG compressed | CC0 1.0 |
| `public/textures/sidewalk_nor_gl.jpg` | [Concrete Floor 03](https://polyhaven.com/a/concrete_floor_03), Matterfield and Rob Tuytel for Poly Haven | 512 px OpenGL tangent normal, resampled and JPEG compressed | CC0 1.0 |
| `public/textures/sidewalk_rough.jpg` | [Concrete Floor 03](https://polyhaven.com/a/concrete_floor_03), Matterfield and Rob Tuytel for Poly Haven | 512 px linear roughness, resampled and JPEG compressed | CC0 1.0 |
| `public/textures/kerb_diff.jpg` | [Concrete Floor 01](https://polyhaven.com/a/concrete_floor_01), Rob Tuytel for Poly Haven | 512 px sRGB albedo, neutral colour balance, resampled and JPEG compressed | CC0 1.0 |
| `public/textures/kerb_nor_gl.jpg` | [Concrete Floor 01](https://polyhaven.com/a/concrete_floor_01), Rob Tuytel for Poly Haven | 512 px OpenGL tangent normal, resampled and JPEG compressed | CC0 1.0 |
| `public/textures/kerb_rough.jpg` | [Concrete Floor 01](https://polyhaven.com/a/concrete_floor_01), Rob Tuytel for Poly Haven | 512 px linear roughness, resampled and JPEG compressed | CC0 1.0 |
| `public/textures/concrete_diff.jpg` | [Dirty Concrete](https://polyhaven.com/a/dirty_concrete), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/concrete_diff.ktx2` | [Dirty Concrete](https://polyhaven.com/a/dirty_concrete), Poly Haven | ETC1S q210 with lower-left origin and full mip chain | CC0 1.0 |
| `public/textures/concrete_nor_gl.jpg` | [Dirty Concrete](https://polyhaven.com/a/dirty_concrete), Poly Haven | Re-encoded as JPEG quality 90 | CC0 1.0 |
| `public/textures/concrete_nor_gl.ktx2` | [Dirty Concrete](https://polyhaven.com/a/dirty_concrete), Poly Haven | ETC1S q210 with lower-left origin and full mip chain | CC0 1.0 |
| `public/textures/concrete_rough.jpg` | [Dirty Concrete](https://polyhaven.com/a/dirty_concrete), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/concrete_rough.ktx2` | [Dirty Concrete](https://polyhaven.com/a/dirty_concrete), Poly Haven | ETC1S q210 with lower-left origin and full mip chain | CC0 1.0 |
| `public/textures/stucco_diff.jpg` | [Plastered Wall 03](https://polyhaven.com/a/plastered_wall_03) by Rob Tuytel, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/stucco_nor_gl.jpg` | [Plastered Wall 03](https://polyhaven.com/a/plastered_wall_03) by Rob Tuytel, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/stucco_rough.jpg` | [Plastered Wall 03](https://polyhaven.com/a/plastered_wall_03) by Rob Tuytel, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/brick_diff.jpg` | [Red Brick](https://polyhaven.com/a/red_brick) by Rob Tuytel, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/brick_nor_gl.jpg` | [Red Brick](https://polyhaven.com/a/red_brick) by Rob Tuytel, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/brick_rough.jpg` | [Red Brick](https://polyhaven.com/a/red_brick) by Rob Tuytel, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/facade_diff.jpg` | [Rectangular Facade Tiles 02](https://polyhaven.com/a/rectangular_facade_tiles_02) by Charlotte Baglioni, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/facade_nor_gl.jpg` | [Rectangular Facade Tiles 02](https://polyhaven.com/a/rectangular_facade_tiles_02) by Charlotte Baglioni, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/facade_rough.jpg` | [Rectangular Facade Tiles 02](https://polyhaven.com/a/rectangular_facade_tiles_02) by Charlotte Baglioni, Poly Haven | Resized to 512 px | CC0 1.0 |
| `public/textures/fir-bough.webp` | [Fir Tree 01](https://polyhaven.com/a/fir_tree_01) by Rico Cilliers and Rob Tuytel, Poly Haven | Cropped bough color and alpha merged into one WebP | CC0 1.0 |
| `public/textures/fir-tip.webp` | [Fir Tree 01](https://polyhaven.com/a/fir_tree_01) by Rico Cilliers and Rob Tuytel, Poly Haven | Cropped branch tip color and alpha merged into one WebP | CC0 1.0 |
| `public/textures/grass_diff.jpg` | [Leafy Grass](https://polyhaven.com/a/leafy_grass), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/grass_nor_gl.jpg` | [Leafy Grass](https://polyhaven.com/a/leafy_grass), Poly Haven | Re-encoded as JPEG quality 90 | CC0 1.0 |
| `public/textures/gravel_diff.jpg` | [Tarred Gravel](https://polyhaven.com/a/tarred_gravel), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/gravel_nor_gl.jpg` | [Tarred Gravel](https://polyhaven.com/a/tarred_gravel), Poly Haven | Re-encoded as JPEG quality 90 | CC0 1.0 |
| `public/textures/gravel_rough.jpg` | [Tarred Gravel](https://polyhaven.com/a/tarred_gravel), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/guardrail_diff.jpg` | [Metal Plate 02](https://polyhaven.com/a/metal_plate_02), Poly Haven | 1k color map | CC0 1.0 |
| `public/textures/hill_grass_diff.jpg` | [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock) by Rob Tuytel, Poly Haven | 2K JPEG quality 85, Malibu hillsides | CC0 1.0 |
| `public/textures/hill_grass_nor_gl.jpg` | [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock) by Rob Tuytel, Poly Haven | 2K OpenGL normal, JPEG quality 85 | CC0 1.0 |
| `public/textures/hill_grass_rough.jpg` | [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock) by Rob Tuytel, Poly Haven | 2K roughness, JPEG quality 85 | CC0 1.0 |
| `public/textures/hill_rock_diff.jpg` | [Aerial Rocks 02](https://polyhaven.com/a/aerial_rocks_02) by Rob Tuytel, Poly Haven | 2K JPEG quality 85, steep hillside rock | CC0 1.0 |
| `public/textures/hill_rock_nor_gl.jpg` | [Aerial Rocks 02](https://polyhaven.com/a/aerial_rocks_02) by Rob Tuytel, Poly Haven | 2K OpenGL normal, JPEG quality 85 | CC0 1.0 |
| `public/textures/guardrail_nor_gl.jpg` | [Metal Plate 02](https://polyhaven.com/a/metal_plate_02), Poly Haven | 1k OpenGL normal map | CC0 1.0 |
| `public/textures/guardrail_rough.jpg` | [Metal Plate 02](https://polyhaven.com/a/metal_plate_02), Poly Haven | 1k roughness map | CC0 1.0 |
| `public/textures/guardrail_post_diff.jpg` | [Brown Planks 03](https://polyhaven.com/a/brown_planks_03) by Rob Tuytel, Poly Haven | 1k color map, recompressed | CC0 1.0 |
| `public/textures/guardrail_post_nor_gl.jpg` | [Brown Planks 03](https://polyhaven.com/a/brown_planks_03) by Rob Tuytel, Poly Haven | 1k OpenGL normal map, recompressed | CC0 1.0 |
| `public/textures/guardrail_post_rough.jpg` | [Brown Planks 03](https://polyhaven.com/a/brown_planks_03) by Rob Tuytel, Poly Haven | 1k roughness map, recompressed | CC0 1.0 |
| `public/textures/rock_diff.jpg` | [Rock Face](https://polyhaven.com/a/rock_face), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/rock_nor_gl.jpg` | [Rock Face](https://polyhaven.com/a/rock_face), Poly Haven | Re-encoded as JPEG quality 90 | CC0 1.0 |
| `public/textures/rock_rough.jpg` | [Rock Face](https://polyhaven.com/a/rock_face), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/tiles_diff.jpg` | [Long White Tiles](https://polyhaven.com/a/long_white_tiles), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |
| `public/textures/tiles_nor_gl.jpg` | [Long White Tiles](https://polyhaven.com/a/long_white_tiles), Poly Haven | Re-encoded as JPEG quality 90 | CC0 1.0 |
| `public/textures/tiles_rough.jpg` | [Long White Tiles](https://polyhaven.com/a/long_white_tiles), Poly Haven | Re-encoded as JPEG quality 85 | CC0 1.0 |

## Sounds

Every Splice sound of the hosted game has a CC0 stand-in here under the same name, so a plain clone plays with full sound. Each was cut, resampled where noted, turned into a seamless loop where noted (the tail crossfaded into the head at equal power), matched in loudness to the sound it stands in for, and encoded to Ogg Vorbis at 44.1 kHz with ffmpeg.

| File | Source | Changes | Licence |
|---|---|---|---|
| `public/audio/fallback/engine.ogg` | [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | | CC0 1.0 |
| `public/audio/fallback/skid.ogg` | [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | | CC0 1.0 |
| `public/audio/fallback/impact.ogg` | [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | | CC0 1.0 |
| `public/audio/engine-loop.ogg` | `audio/fallback/engine.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | 0.25 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/engine-idle-loop.ogg` | `audio/fallback/engine.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | resampled 0.62x, 0.25 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/engine-low-loop.ogg` | `audio/fallback/engine.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | resampled 0.8x, 0.25 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/engine-mid-loop.ogg` | `audio/fallback/engine.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | 0.25 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/engine-high-loop.ogg` | `audio/fallback/engine.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | resampled 1.3x, 0.25 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/skid-loop.ogg` | `audio/fallback/skid.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | 0.2 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/skid-loop-2.ogg` | `audio/fallback/skid.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | resampled 0.88x, 0.2 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/rain-loop.ogg` | `amb_rain_loop_1.ogg` from [Amb Rain Loop 1](https://opengameart.org/content/amb-rain-loop-1) by kresiek-the-furry | 10 s to 18 s, 1 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/rain-heavy-loop.ogg` | `amb_rain2.ogg` from [Amb Rain Loop 2](https://opengameart.org/content/amb-rain-loop-2) by kresiek-the-furry | 60 s to 68 s, 1 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/wind-loop.ogg` | `wind woosh loop.ogg` from [Wind Whoosh Loop](https://opengameart.org/content/wind-whoosh-loop) by sketchman3 | 0 s to 5.9 s, 0.8 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/road-wet-loop.ogg` | `loop_rain.ogg` from [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) by rubberduck | 0 s to 6.8 s, high-pass 300 Hz, 0.8 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/gravel-loop.ogg` | `rolling.ogg` from [30 CC0 SFX loops](https://opengameart.org/content/30-cc0-sfx-loops) by rubberduck | 0.2 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/scrape-loop.ogg` | `scrape-1.ogg` from [Scrapes](https://opengameart.org/content/scrapes) by antumdeluge | 0.25 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/nitro-loop.ogg` | `noise_02.ogg` from [30 CC0 SFX loops](https://opengameart.org/content/30-cc0-sfx-loops) by rubberduck | 0.6 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/impact.ogg` | `audio/fallback/impact.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | level matched | CC0 1.0 |
| `public/audio/impact-heavy.ogg` | `bfh1_metal_hit_01.ogg` from [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/impact-light.ogg` | `metal_hit_02.ogg` from [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/boost.ogg` | `phaserUp3.mp3` from [63 Digital sound effects](https://opengameart.org/content/63-digital-sound-effects-lasers-phasers-space-etc) by Kenney | resampled 0.7x, level matched | CC0 1.0 |
| `public/audio/boost-end.ogg` | `phaserDown2.mp3` from [63 Digital sound effects](https://opengameart.org/content/63-digital-sound-effects-lasers-phasers-space-etc) by Kenney | resampled 0.7x, level matched | CC0 1.0 |
| `public/audio/engine-start.ogg` | `generic_car_startengine.wav` from [Car Engine Start 01](https://opengameart.org/content/car-engine-start-01) by looneybits | level matched | CC0 1.0 |
| `public/audio/gear-shift.ogg` | `sfx100v2_switch_01.ogg` from [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck | level matched | CC0 1.0 |
| `public/audio/turbo-blowoff.ogg` | `sfx100v2_air_01.ogg` from [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck | 0 s to 1.3 s, level matched | CC0 1.0 |
| `public/audio/backfire-1.ogg` | `explosion.ogg` from [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) by rubberduck | 0 s to 0.6 s, low-pass 2500 Hz, level matched | CC0 1.0 |
| `public/audio/backfire-2.ogg` | `explosion.ogg` from [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) by rubberduck | 0 s to 0.5 s, resampled 1.15x, low-pass 2500 Hz, level matched | CC0 1.0 |
| `public/audio/tyre-chirp.ogg` | `audio/fallback/skid.ogg` from [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing) by Kenney | 0 s to 0.35 s, resampled 1.2x, level matched | CC0 1.0 |
| `public/audio/splash.ogg` | `splash_03.ogg` from [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/thunder-1.ogg` | `sfx100v2_thunder_01.ogg` from [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck | level matched | CC0 1.0 |
| `public/audio/thunder-2.ogg` | `sfx100v2_thunder_01.ogg` from [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck | resampled 0.8x, level matched | CC0 1.0 |
| `public/audio/ui-hover.ogg` | `select_001.ogg` from [Interface Sounds](https://opengameart.org/content/interface-sounds) by Kenney | level matched | CC0 1.0 |
| `public/audio/ui-click.ogg` | `click_001.ogg` from [Interface Sounds](https://opengameart.org/content/interface-sounds) by Kenney | level matched | CC0 1.0 |
| `public/audio/ui-start.ogg` | `confirmation_002.ogg` from [Interface Sounds](https://opengameart.org/content/interface-sounds) by Kenney | level matched | CC0 1.0 |
| `public/audio/countdown-beep.ogg` | `synth_beep_01.ogg` from [50 CC0 retro / synth SFX](https://opengameart.org/content/50-cc0-retro-synth-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/countdown-go.ogg` | `synth_beep_02.ogg` from [50 CC0 retro / synth SFX](https://opengameart.org/content/50-cc0-retro-synth-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/lap-complete.ogg` | `confirmation_004.ogg` from [Interface Sounds](https://opengameart.org/content/interface-sounds) by Kenney | level matched | CC0 1.0 |
| `public/audio/best-lap.ogg` | `power_up_03.ogg` from [50 CC0 retro / synth SFX](https://opengameart.org/content/50-cc0-retro-synth-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/score-bank.ogg` | `retro_coin_01.ogg` from [50 CC0 retro / synth SFX](https://opengameart.org/content/50-cc0-retro-synth-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/combo-up.ogg` | `powerUp2.mp3` from [63 Digital sound effects](https://opengameart.org/content/63-digital-sound-effects-lasers-phasers-space-etc) by Kenney | level matched | CC0 1.0 |
| `public/audio/drift-fail.ogg` | `error_004.ogg` from [Interface Sounds](https://opengameart.org/content/interface-sounds) by Kenney | level matched | CC0 1.0 |
| `public/audio/horn.ogg` | `Car_Horn.ogg` from [Car Sound Effects Pack (Low Quality)](https://opengameart.org/content/car-sound-effects-pack-low-quality) by ggbotnet | level matched | CC0 1.0 |
| `public/audio/meme-kick-1.ogg` | `hit_01.ogg` from [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-kick-2.ogg` | `hit_02.ogg` from [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-kick-3.ogg` | `hit_03.ogg` from [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-kick-4.ogg` | `hit_04.ogg` from [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-kick-5.ogg` | `sfx100v2_hit_01.ogg` from [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-kick-6.ogg` | `sfx100v2_hit_02.ogg` from [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-kick-7.ogg` | `sfx100v2_hit_03.ogg` from [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-kick-8.ogg` | `bfh1_hit_05.ogg` from [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-whoosh.ogg` | `swish-1.wav` from [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack) by artisticdude | level matched | CC0 1.0 |
| `public/audio/meme-whoosh-2.ogg` | `swish-7.wav` from [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack) by artisticdude | level matched | CC0 1.0 |
| `public/audio/meme-whoosh-3.ogg` | `whoosh.wav` from [18 Random Video Game Sound Effects](https://opengameart.org/content/18-random-video-game-sound-effects) by Bart Kelsey | level matched | CC0 1.0 |
| `public/audio/meme-slide-whistle.ogg` | `highUp.mp3` from [63 Digital sound effects](https://opengameart.org/content/63-digital-sound-effects-lasers-phasers-space-etc) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-slide-whistle-2.ogg` | `highDown.mp3` from [63 Digital sound effects](https://opengameart.org/content/63-digital-sound-effects-lasers-phasers-space-etc) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-slide-whistle-3.ogg` | `phaserUp1.mp3` from [63 Digital sound effects](https://opengameart.org/content/63-digital-sound-effects-lasers-phasers-space-etc) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-airhorn.ogg` | `Car_Horn.ogg` from [Car Sound Effects Pack (Low Quality)](https://opengameart.org/content/car-sound-effects-pack-low-quality) by ggbotnet | resampled 1.5x, level matched | CC0 1.0 |
| `public/audio/meme-airhorn-2.ogg` | `Car_Horn.ogg` from [Car Sound Effects Pack (Low Quality)](https://opengameart.org/content/car-sound-effects-pack-low-quality) by ggbotnet | resampled 1.8x, level matched | CC0 1.0 |
| `public/audio/meme-vocal-1.ogg` | `combo.ogg` from [Voiceover Pack: Fighter](https://opengameart.org/content/voiceover-pack-fighter-40-taunts) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-vocal-2.ogg` | `multi_kill.ogg` from [Voiceover Pack: Fighter](https://opengameart.org/content/voiceover-pack-fighter-40-taunts) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-vocal-3.ogg` | `flawless_victory.ogg` from [Voiceover Pack: Fighter](https://opengameart.org/content/voiceover-pack-fighter-40-taunts) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-vocal-4.ogg` | `combo_breaker.ogg` from [Voiceover Pack: Fighter](https://opengameart.org/content/voiceover-pack-fighter-40-taunts) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-vocal-5.ogg` | `winner.ogg` from [Voiceover Pack: Fighter](https://opengameart.org/content/voiceover-pack-fighter-40-taunts) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-vocal-6.ogg` | `fight.ogg` from [Voiceover Pack: Fighter](https://opengameart.org/content/voiceover-pack-fighter-40-taunts) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-vocal-7.ogg` | `congratulations.ogg` from [Voiceover Pack](https://opengameart.org/content/voiceover-pack-40-lines) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-vocal-8.ogg` | `new_highscore.ogg` from [Voiceover Pack](https://opengameart.org/content/voiceover-pack-40-lines) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-vocal-9.ogg` | `war_go_go_go.ogg` from [Voiceover Pack](https://opengameart.org/content/voiceover-pack-40-lines) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-bus-horn.ogg` | `Car_Horn.ogg` from [Car Sound Effects Pack (Low Quality)](https://opengameart.org/content/car-sound-effects-pack-low-quality) by ggbotnet | resampled 0.7x, level matched | CC0 1.0 |
| `public/audio/meme-horn-2.ogg` | `bicycle-horn-1.wav` from [Bicycle Horn](https://opengameart.org/content/bicycle-horn) by antumdeluge | level matched | CC0 1.0 |
| `public/audio/meme-horn-3.ogg` | `Car_Horn.ogg` from [Car Sound Effects Pack (Low Quality)](https://opengameart.org/content/car-sound-effects-pack-low-quality) by ggbotnet | resampled 1.2x, level matched | CC0 1.0 |
| `public/audio/meme-horn-4.ogg` | `squeak.wav` from [18 Random Video Game Sound Effects](https://opengameart.org/content/18-random-video-game-sound-effects) by Bart Kelsey | level matched | CC0 1.0 |
| `public/audio/meme-ouch.ogg` | `ogre2.wav` from [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack) by artisticdude | level matched | CC0 1.0 |
| `public/audio/meme-ouch-2.ogg` | `giant3.wav` from [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack) by artisticdude | level matched | CC0 1.0 |
| `public/audio/meme-ouch-3.ogg` | `ogre4.wav` from [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack) by artisticdude | level matched | CC0 1.0 |
| `public/audio/meme-crash.ogg` | `qubodup-crash.ogg` from [Crash Collision](https://opengameart.org/content/crash-collision) by qubodup | level matched | CC0 1.0 |
| `public/audio/meme-crash-2.ogg` | `bfh1_glass_breaking_02.ogg` from [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-crash-3.ogg` | `bfh1_metal_falling_01.ogg` from [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) by rubberduck | level matched | CC0 1.0 |
| `public/audio/meme-fanfare.ogg` | `fanfare_3.ogg` from [Classic Fanfare Lick](https://opengameart.org/content/classic-fanfare-lick) by fvcalderan | level matched | CC0 1.0 |
| `public/audio/meme-fanfare-2.ogg` | `life.ogg` from [8bit Fanfare Jingle (The Lick)](https://opengameart.org/content/8bit-fanfare-jingle-the-lick) by haley-halcyon | level matched | CC0 1.0 |
| `public/audio/meme-record-scratch.ogg` | `scratch_001.ogg` from [Interface Sounds](https://opengameart.org/content/interface-sounds) by Kenney | level matched | CC0 1.0 |
| `public/audio/meme-boing-1.ogg` | `boing.wav` from [18 Random Video Game Sound Effects](https://opengameart.org/content/18-random-video-game-sound-effects) by Bart Kelsey | level matched | CC0 1.0 |
| `public/audio/meme-boing-2.ogg` | `bung_01.mp3` from [Boings](https://opengameart.org/content/boings) by ezduzziteh | level matched | CC0 1.0 |
| `public/audio/coastal-gulls.ogg` | [Seagull by AlienXXX, Freesound](https://freesound.org/people/AlienXXX/sounds/798340/) | Selected calls, filtered, mono Ogg Vorbis | CC0 1.0 |
| `public/audio/lobby-music.ogg` | `Juhani Junkala [Retro Game Music Pack] Title Screen.wav` from [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) by Juhani Junkala (SubspaceAudio) | 1 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/race-music-1.ogg` | `Juhani Junkala [Retro Game Music Pack] Level 1.wav` from [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) by Juhani Junkala (SubspaceAudio) | 1.5 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/race-music-2.ogg` | `Juhani Junkala [Retro Game Music Pack] Level 2.wav` from [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) by Juhani Junkala (SubspaceAudio) | 1.5 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/music-loop.ogg` | `Juhani Junkala [Retro Game Music Pack] Level 3.wav` from [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) by Juhani Junkala (SubspaceAudio) | 1.5 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/meme-music-loop.ogg` | `main1_not_looped.flac` from [Skateboard Car Chase](https://opengameart.org/content/skateboard-car-chase) by bertsz | 1.5 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/meme-music-loop-2.ogg` | `Juhani Junkala [Retro Game Music Pack] Ending.wav` from [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action) by Juhani Junkala (SubspaceAudio) | 1.5 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/meme-music-loop-3.ogg` | `shop_not_looped.flac` from [Skateboard Car Chase](https://opengameart.org/content/skateboard-car-chase) by bertsz | 1.5 s crossfade loop, level matched | CC0 1.0 |
| `public/audio/radio/labubu.ogg` | Original track `labubu-master.wav` | loudness normalised, encoded to Ogg Vorbis 148 kbps | Own work, MIT |
| `public/audio/turbo-blowoff-1.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/turbo-blowoff-2.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/turbo-blowoff-3.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/turbo-blowoff-4.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/backfire-3.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/backfire-4.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/boost-1.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/boost-2.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/boost-3.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/boost-end-1.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/boost-end-2.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/boost-end-3.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/gear-shift-1.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/gear-shift-2.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/gear-shift-3.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/radio-static-1.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/radio-static-2.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/passby-1.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/passby-2.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/passby-3.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/police-siren-loop.ogg` | Generated for Rainline with ElevenLabs Sound Effects | looped, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/police-radio-1.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/police-radio-2.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/wanted-up.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |
| `public/audio/chase-escaped.ogg` | Generated for Rainline with ElevenLabs Sound Effects | trimmed, loudness normalised to Ogg Vorbis | Own work, MIT |

## Images

| File | Source | Licence |
|---|---|---|
| `public/og.jpg` | Screenshot of the game | Own work, MIT |
| `public/favicon.svg`, `public/apple-touch-icon.png`, `public/icon-256.png`, `public/icon-512.png` | Drawn for this project | Own work, MIT |
| `blender/textures/*.png` | Generated by `blender/car_textures.py` (badge, plates and decals of the fictional Kaldera make) | Own work, MIT |
| `docs/*.png` | Screenshots of the game. `docs/beaver.png` shows the hosted build, with the private roadside cast | Own work, MIT |
