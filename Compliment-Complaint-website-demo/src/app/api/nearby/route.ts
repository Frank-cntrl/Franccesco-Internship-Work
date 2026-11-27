import { NextRequest, NextResponse } from "next/server";

// Map common search categories to OpenStreetMap tags
const CATEGORY_TO_OSM: Record<string, string> = {
  restaurant: '["amenity"="restaurant"]',
  cafe: '["amenity"="cafe"]',
  "fast food": '["amenity"="fast_food"]',
  hotel: '["tourism"="hotel"]',
  store: '["shop"]',
  grocery: '["shop"="supermarket"]',
  supermarket: '["shop"="supermarket"]',
  bank: '["amenity"="bank"]',
  hospital: '["amenity"="hospital"]',
  clinic: '["amenity"="clinic"]',
  doctor: '["amenity"="doctors"]',
  pharmacy: '["amenity"="pharmacy"]',
  gym: '["leisure"="fitness_centre"]',
  bar: '["amenity"="bar"]',
  gas: '["amenity"="fuel"]',
  "gas station": '["amenity"="fuel"]',
  salon: '["shop"="hairdresser"]',
  dentist: '["amenity"="dentist"]',
  mechanic: '["shop"="car_repair"]',
  "car repair": '["shop"="car_repair"]',
  school: '["amenity"="school"]',
  laundry: '["shop"="laundry"]',
};

function getOsmTag(category: string): string {
  const lower = category.toLowerCase().trim();
  // Direct match
  if (CATEGORY_TO_OSM[lower]) return CATEGORY_TO_OSM[lower];
  // Partial match
  for (const [key, val] of Object.entries(CATEGORY_TO_OSM)) {
    if (lower.includes(key) || key.includes(lower)) return val;
  }
  // Fallback: search for any named amenity/shop
  return '["amenity"]';
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lat = searchParams.get("lat");
  const lon = searchParams.get("lon");
  const category = searchParams.get("category") || "restaurant";
  const radius = searchParams.get("radius") || "2000"; // 2km default

  if (!lat || !lon) {
    return NextResponse.json(
      { error: "lat and lon are required" },
      { status: 400 }
    );
  }

  const osmTag = getOsmTag(category);

  // Overpass API query to find nearby places with names
  const query = `
    [out:json][timeout:10];
    (
      node${osmTag}["name"](around:${radius},${lat},${lon});
      way${osmTag}["name"](around:${radius},${lat},${lon});
    );
    out center 15;
  `;

  try {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: "Failed to search nearby places" },
        { status: 502 }
      );
    }

    const data = await res.json();

    interface OsmElement {
      tags?: Record<string, string>;
      lat?: number;
      lon?: number;
      center?: { lat: number; lon: number };
    }

    const places = (data.elements as OsmElement[])
      .filter((el) => el.tags?.name)
      .map((el) => {
        const tags = el.tags!;
        const elLat = el.lat ?? el.center?.lat;
        const elLon = el.lon ?? el.center?.lon;

        // Calculate rough distance
        let distance = "";
        if (elLat && elLon) {
          const d = haversine(
            parseFloat(lat),
            parseFloat(lon),
            elLat,
            elLon
          );
          distance =
            d < 1
              ? `${Math.round(d * 1000)}m away`
              : `${d.toFixed(1)}km away`;
        }

        const addressParts = [
          tags["addr:housenumber"],
          tags["addr:street"],
          tags["addr:city"],
        ].filter(Boolean);

        return {
          name: tags.name,
          address: addressParts.join(" ") || undefined,
          distance,
          cuisine: tags.cuisine || undefined,
        };
      })
      .slice(0, 10); // Limit to 10 results

    return NextResponse.json({ places });
  } catch (err) {
    console.error("Nearby search error:", err);
    return NextResponse.json(
      { error: "Failed to search nearby places" },
      { status: 500 }
    );
  }
}

// Haversine formula for distance between two lat/lon points in km
function haversine(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
