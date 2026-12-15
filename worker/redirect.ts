const COASTLINE = "https://coastline.openwebarcade.com/";

export default {
  fetch(): Response {
    return new Response(null, { status: 301, headers: { Location: COASTLINE, "Cache-Control": "public, max-age=3600" } });
  },
};
