import { NextResponse } from "next/server";
import { getPublicBotStats } from "@/src/backend/services/seoData";
import { getPublicBaseUrl } from "@/src/backend/config/env";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const publicNetwork = await getPublicBotStats();
    return NextResponse.json(
      {
        name: "BloodNet",
        url: getPublicBaseUrl(),
        description:
          "Free global blood donor, organ donor, and patient connection platform.",
        urgentBloodHelp: {
          url: getPublicBaseUrl() + "/emergency-blood-help",
          purpose: "Free volunteer directory search by country, city, area and hospital-requested blood group.",
          safety: "Contact the hospital or local emergency services first. Do not delay care for a reply.",
          limitations: "Listings do not confirm availability, blood stock, eligibility or compatibility.",
          locations: getPublicBaseUrl() + "/coverage.json",
        },
        dataPolicy:
          publicNetwork.publicCountingPolicy,
        references: {
          capabilities: "/about",
          coverage: "/countries",
          placeDirectory: "/network/places",
          placeCountsAndListings: "/coverage.json",
          currentStatistics: "/statistics",
          directory: "/blood",
          urgentBloodSearch: "/emergency-blood-help",
          coordinationGuide: "/guides/coordinate-an-urgent-blood-request",
          privateRecordsGuide: "/guides/protect-medical-records",
        },
        regionalEditions: [
          { country: "Bangladesh", path: "/bangladesh" },
          { country: "India", path: "/india" },
          { country: "Pakistan", path: "/pakistan" },
          { country: "Nepal", path: "/nepal" },
          { country: "United States", path: "/us" },
        ],
        publicNetwork,
        generatedAt: new Date().toISOString(),
        lastUpdated: publicNetwork.lastUpdated,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { success: false, message: "Failed to generate public site state." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
