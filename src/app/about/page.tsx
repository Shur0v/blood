import type { Metadata } from "next";
import SeoStaticPage from "@/src/components/SeoStaticPage";

export const dynamic='force-dynamic';

export const metadata: Metadata = { title: "About BloodNet", description: "Find blood donor contacts by blood group and city, explore recorded country coverage, and learn how BloodNet keeps personal medical records private.", alternates: { canonical: "/about" } };

export default function AboutPage() {
  return (
    <SeoStaticPage pageKey="about" eyebrow="About BloodNet" title="A Global Donor Connection Network" description="BloodNet helps patients, families and volunteers find local donor contacts and coordinate voluntary donation.">
      <h2>Find donor contacts by blood group and city</h2>
      <p>Start with the <a href="/blood">free blood donor directory</a> to look up individual donors and community contacts. For organ donation, see the <a href="/organ">pledge directory and approved requests</a>. Confirm availability directly and coordinate donation with the collecting service.</p>
      <h2>See where BloodNet has recorded coverage</h2>
      <p>Explore <a href="/countries">coverage by country</a>, including editions for <a href="/bangladesh">Bangladesh</a>, <a href="/india">India</a>, <a href="/pakistan">Pakistan</a>, <a href="/nepal">Nepal</a> and the <a href="/us">United States</a>. <a href="/statistics">Public statistics</a> show the latest individual donor and community listing totals. They describe directory participation.</p>
      <h2>Keep medical documents in one private place</h2>
      <p>Patients can sign in to store reports and prescriptions by their original date. See the <a href="/guides/protect-medical-records">medical records guide</a> for how private documents are handled. A separate clinician workflow for delivering readable prescriptions after in-person visits is planned for Bangladesh first.</p>
    </SeoStaticPage>
  );
}
