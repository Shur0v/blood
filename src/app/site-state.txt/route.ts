import { getPublicBotStats } from "@/src/backend/services/seoData";
import { getPublicBaseUrl } from "@/src/backend/config/env";

export async function GET() {
  try {
    const stats = await getPublicBotStats();
    const body = [
      "BloodNet public site state",
      `URL: ${getPublicBaseUrl()}`,
      "Purpose: Free global blood donor, organ donor, and patient connection platform.",
      "Capabilities and practical guidance: /about, /blood, /organ, /guides.",
      "Recorded directory coverage: /countries and /statistics.",
      "Regional editions: /bangladesh, /india, /pakistan, /nepal, /us.",
      `Registered donors: ${stats.registeredDonors}`,
      `Active registered donors: ${stats.activeRegisteredDonors}`,
      `Active individual blood donor listings: ${stats.individualBloodListings}`,
      `Community organisation listings: ${stats.communityListings}`,
      `Active blood-directory listings including community organisations: ${stats.totalListingCount}`,
      `Active countries: ${stats.activeCountries}`,
      `Active cities: ${stats.activeCities}`,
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
