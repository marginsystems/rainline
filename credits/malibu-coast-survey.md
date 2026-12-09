# Malibu coast survey materials

The mountain backdrop uses public-domain [USGS 3D Elevation Program data](https://data.usgs.gov/datacatalog/data/USGS%3A4f34caac-f28f-4ea0-8d82-eafb2b8f9a5d) for the Santa Monica Mountains. It is vertically scaled and fitted around Rainline’s fictional playable map. It does not determine the road grades.

Use the [USGS elevation export](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage) with `bbox=-118.97,33.985,-118.55,34.17`, `bboxSR=4326`, `imageSR=4326`, `size=512,256`, `pixelType=F32`, `format=tiff`, `adjustAspectRatio=false`, `renderingRule={"rasterFunction":"None"}` and `f=image`. Run `python3 tools/bake-malibu-elevation.py source.tif src/world/open-world/malibu-elevation-data.ts`.

| Files | Source | License |
| --- | --- | --- |
| `public/textures/worn_asphalt_diff.jpg`, `public/textures/worn_asphalt_nor_gl.jpg`, `public/textures/worn_asphalt_rough.jpg` | [Worn Asphalt](https://polyhaven.com/a/worn_asphalt) by Amal Kumar, Poly Haven. Original 1K color, normal and roughness maps. | CC0 1.0 |
| `public/models/scenery/coastal-yacht.glb` | [Sailing Yacht](https://tevy.dev/models/sailing-yacht) by tevy, original v1 LOD2. The sailing configuration hides the furled sails. | CC0 1.0 |
