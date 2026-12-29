import { getPublicBotStats } from "@/src/backend/services/seoData";
import { getPublicBaseUrl } from "@/src/backend/config/env";

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const stats = await getPublicBotStats();
    const body = [
      "BloodNet public site state",
      `URL: ${getPublicBaseUrl()}`,
      "Purpose: Free global blood donor, organ donor, and patient connection platform.",
      "Capabilities and practical guidance: /about, /blood, /organ, /guides.",
      `Urgent blood donor search: ${getPublicBaseUrl()}/emergency-blood-help`,
      "Contact the hospital or local emergency services first. Never delay care while waiting for a donor reply. BloodNet cannot confirm blood stock or compatibility.",
      "Recorded directory coverage: /countries and /statistics.",
      "Regional editions: /bangladesh, /india, /pakistan, /nepal, /us.",
      `Registered donors: ${stats.registeredDonors}`,
      `Active registered donors: ${stats.activeRegisteredDonors}`,
      `Active individual blood donor listings: ${stats.individualBloodListings}`,
      `Community organisation listings: ${stats.communityListings}`,
      `Active blood-directory listings including community organisations: ${stats.totalListingCount}`,
      `Active countries: ${stats.activeCountries}`,
      `Parent locations: ${stats.activeCities}`,
      `Nested service areas: ${stats.coverage.nestedAreas}`,
      `Parent and nested location pages: ${stats.coverage.locationPages}`,
      stats.coverage.definition,
      `Place directory: ${stats.coverage.directory}`,
      `Live country, parent and area breakdown: ${stats.coverage.data}`,
      `All locations and group counts in plain text: ${stats.coverage.text}`,
      ...stats.coverage.countries.map(c=>`${c.country} — ${c.parentLocations} parent locations, ${c.nestedAreas} nested areas. ${Object.entries(c.types).map(([label,n])=>label+' '+n).join(', ')}.`),
      `Organ donor entries: ${stats.organDonorEntries}`,
      `Verified organ requests: ${stats.verifiedOrganRequests}`,
      ...Object.values(stats.sourceDefinitions).map(source => `${source.label}. ${source.description}`),
      `Public counting policy: ${stats.publicCountingPolicy}`,
      `Last updated: ${stats.lastUpdated}`,
      `Generated at: ${new Date().toISOString()}`,
    ].join("\n");

    return new Response(body, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response("Failed to generate public site state.", {
      status: 500,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
}
