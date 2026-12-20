
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

type GeoResult = {
  name?: string;
  admin1?: string;
  admin2?: string;
  country_code?: string;
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z]/g, "");
}

function response(
  cities: Array<{
    name: string;
    district: string;
    label: string;
  }>
) {
  return NextResponse.json(
    { cities },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

export async function GET(req: NextRequest) {
  const q = (
    req.nextUrl.searchParams.get("q") || ""
  ).trim();

  const state = (
    req.nextUrl.searchParams.get("state") || ""
  ).trim();

  if (
    q.length < 2 ||
    q.length > 80 ||
    !/^[\p{L}\p{M}\s.'()-]+$/u.test(q)
  ) {
    return response([]);
  }

  if (
    !ALLOWED_STATES.includes(
      state as (typeof ALLOWED_STATES)[number]
    )
  ) {
    return response([]);
  }

  try {
    const url = new URL(
      "https://geocoding-api.open-meteo.com/v1/search"
    );

    url.searchParams.set("name", q);
    url.searchParams.set("count", "50");
    url.searchParams.set("language", "en");
    url.searchParams.set("format", "json");
    url.searchParams.set("countryCode", "IN");

    const result = await fetch(url.toString(), {
      signal: AbortSignal.timeout(10000),
      next: {
        revalidate: 3600,
      },
    });

    if (!result.ok) {
      throw new Error(
        `City search service failed (${result.status}).`
      );
    }

    const data = await result.json();

    const results: GeoResult[] = Array.isArray(
      data?.results
    )
      ? data.results
      : [];

    const target = normalize(state);

    const filtered = results
      .filter((place) => {
        if (place.country_code !== "IN") return false;

        const admin = normalize(place.admin1 || "");

        return (
          admin === target ||
          (target === "delhi" &&
            admin.includes("delhi"))
        );
      })
      .filter(
        (place) =>
          typeof place.name === "string" &&
          place.name.trim().length > 0
      )
      .map((place) => {
        const name = place.name!.trim();

        const district = (
          place.admin2 ||
          place.admin1 ||
          ""
        ).trim();

        return {
          name,
          district,
          label: [
            name,
            place.admin2,
            place.admin1,
          ]
            .filter(Boolean)
            .join(", "),
        };
      });

    const unique = [
      ...new Map(
        filtered.map((city) => [
          normalize(city.label),
          city,
        ])
      ).values(),
    ].slice(0, 10);

    return response(unique);
  } catch (error) {
    console.error("City search failed:", error);
    return response([]);
  }
}
