import type { Metadata } from "next";
import SeoStaticPage from "@/src/components/SeoStaticPage";

export const dynamic='force-dynamic';

export const metadata: Metadata = { title: "Request Blood Help", description: "Guidance for finding urgent blood donor support by blood group and city through BloodNet.", alternates: { canonical: "/request-blood" } };

export default function RequestBloodPage() {
  return <SeoStaticPage pageKey="request-blood" eyebrow="Request blood" title="Find Blood Help by City and Group" description="Search the BloodNet public pages by blood group and city, then coordinate with donors safely through approved contact rules.">
    <p>In an emergency, contact the hospital or local emergency services first. Do not wait for a donor reply.</p>
    <a className="inline-block rounded-xl bg-rose-800 px-5 py-3 font-bold text-white" href="/emergency-blood-help">Find donors near the hospital</a>
  </SeoStaticPage>;
}
