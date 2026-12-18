import Link from "next/link";
import ClinicalVerificationPanel from "@/src/components/ClinicalVerificationPanel";

export default function PrescribeSiteAdministration() {
  return <section className="space-y-6">
    <div>
      <h2 className="text-3xl font-semibold tracking-tight">Prescribe.site</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
        Review clinicians and approved practices for prescription delivery to BloodNet.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a className="admin-action" href="https://prescribe.site">Open Prescribe.site</a>
        <Link className="admin-action" href="/private/console-0be5626d4305f192e37e/workspace/medical-operations">Delivery and configuration</Link>
      </div>
    </div>
    <ClinicalVerificationPanel/>
  </section>;
}
