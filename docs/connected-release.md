# BloodNet presentation and community pilot

## Routes

Open /presentation manually. The portal and /presentation/overview are unlisted and free. The corporate, government, hospitals and fundraising presentations require individual access grants. Append ?lang=bn to start in Bangla and &lite=1 for fewer assets and motion. The main site and donor directory carry no links to these pages. /incidents accepts signed-in resident observations. /government is a separate operational sign-in.

## Running a meeting

1. From the private administration workspace, open Presentations. Select a story and expand a chapter to edit the English and Bangla heading, body and notes. Save, open the saved preview and publish. Changes use a revision check. If another editor has saved first, reload before continuing.
2. Under Partner access, pick the required audiences, start time and expiry. Optional branding is scoped to that credential and the corporate and hospital experiences. Copy the generated password before dismissing it. Reset, suspension and revocation invalidate sessions on their next server request. A presentation already delivered to a browser can remain visible, so close it at the end of the meeting.
3. Open the unlisted URL using a fresh browser profile. Select the presentation, sign in, and switch languages as needed. F controls fullscreen. Use arrows, Page Up, Page Down, Space, Home, End or the chapter list. Swipe horizontally on mobile. The notebook displays speaker notes on the shared screen. Use the reset button between meetings and sign out afterwards.
4. To remove a story, withdraw it in the library. Restore a previous published revision to bring it back. Every demonstration is illustrative. Directory statistics use the database configured for this instance. Never present empty development counts as live traffic.

## Incident operations

Only assign government access after independent identity verification and institutional approval. Record the approval reference, use the smallest appropriate area and set an expiry. Transfer the one-time setup key separately from the generated password. Enroll in a compatible TOTP authenticator using the standard six-digit 30-second setting. Revoke access in Government access and issue a fresh ID if a device is lost.

Open Community incidents as an administrator. Inspect the source report, date and evidence. Use the original reference for duplicates. Referred observations require investigation by the relevant authority. Record the confirming source before closing. A status describes review progress. Case counts and official surveillance remain distinct.

The government display uses complete weekly cells aligned to Bangladesh time. Four and twelve weeks approximate the staff 30- and 90-day windows. Cells with fewer than five reporting accounts are withheld. Aggregated results exclude all withheld cells. No automatic dashboard polling is required. Use Refresh for a new snapshot.

## Release and recovery

Review migration 20261218160000_connected. Rehearse against a restored isolated PostgreSQL copy. Keep the existing JWT_SECRET and MEDICAL_RECORDS_ENCRYPTION_KEY. The latter protects reports, review notes, evidence and government authenticator seeds. Preserve it separately from backups. The existing PostgreSQL backup captures these tables and their byte columns. Restrict private evidence access and verify a restore with the same keys before admitting real reports. Configure the reverse proxy to accept 16 MiB at /api/incidents and prohibit caching private route responses.

Run npm ci, npm run guide:check and npm run build in staging. Use the existing bash ./deploy-prod.sh workflow only after review, backup and staging acceptance. Check /api/health, test expired and revoked credentials, and verify a single pilot submission and the aggregate-only government page. Reissue credentials in the deployed database. Local credentials are isolated. For rollback, suspend access, revert the application release using the established procedure, and retain the additive tables. Reconcile migration history before deploying an older schema checker. Never reset production to roll back a presentation.

## Boundaries and credits

The regional map uses simplified BBS/OCHA data via HDX. Source details and demonstration photographs are in public/exhibition/credits.txt. The boundary edition covers administrative areas, with no individual coordinates. Verify local naming and update assignments before broader rollout.

Prescribe.site is represented by a synthetic visit. Production activation requires verified clinician login, practice assignments, tested consent and signing, delivery retries, monitoring, restore and clinical review. The mobile preview is a navigation demonstration. A native app should share the BloodNet account, availability and discovery APIs, require user-controlled permissions and secure local storage, and undergo independent notification and device testing. Paid campaign publishing, partner access to operational analytics, hospital inventory and live clinical delivery are separate releases.

## Pilot operations checklist

Use the Presentations workspace under Incident staff to give an existing manager an expiring Reviewer or Supervisor grant. After staff login, open /incidents/review. Reviewers can see assigned reports and their attachments. Supervisors can assign cases and record official action across the pilot. Revoke access in the same workspace. Government access uses separate credentials and a separate dashboard. Never issue a staff login for an aggregate viewer.

In Community incidents, choose a division, district or area. Compare like periods, review the associated table and investigate duplicate groups before referral. Record the destination and official reference in the reference field. Distinguish observation volume from evidence of a hazard. Assign a response owner and an escalation contact before inviting residents. Confirm the authority channel outside the dashboard. No agency is contacted automatically.

Run npx tsx src/backend/scripts/incidentRetention.ts to inspect eligible counts without deleting anything. After reviewing the retention policy, legal holds and backups, schedule the same command with --apply on an approved daily schedule. This removes images more than 90 days after closure and clears contact associations, descriptions, assignment and free-text notes after one year. A hold on CommunityIncident prevents processing. Archive and backup copies require their own retention policy. Check the exit code and investigate failures before retrying.

## QA and preview setup

Build with npm run build so that the local MapLibre worker and the Lite boundaries are prepared. npm start serves the production build. The presentation route checks access on each server content request. The demonstration JS, sample images and maps are public assets. Never put confidential campaign material there. All private chapter copy, revisions and access-specific sample values are served through the authorized APIs. PRESENTATION_PUBLIC_STATS=1 allows an isolated preview to read only the approved public directory summary from the BloodNet site. Production normally uses its local database.

Use a disposable PostgreSQL cluster and synthetic data for the opt-in integration suite. Never point the suite at a real user database. Run npx tsx --test tests/connected.test.ts for the basic inventory and threshold checks. The integration suite requires BN_CONNECTED_TEST=1, a dedicated migrated postgres database on port 55477, the site origin http://127.0.0.1:3189 and fresh temporary credentials and encryption keys.

For browser tests, run the built application on the loopback address above with Chrome and @playwright/test available. Provide BN_DEMO_CORPORATE_ID and BN_DEMO_CORPORATE_PASSWORD in the test process, and the corresponding GOVERNMENT, HOSPITALS and FUNDRAISING pairs. Run node tests/presentation-preview.cjs. The checks expect the original published chapters. Use a fresh set of test logins if the earlier set has expired. Screenshots are written to the operating system temporary directory in bn2027screens. No credentials belong in the repository.

## Production readiness review

- Public donor discovery, contact, profile and registration remain on their existing routes. Incident reporting is available by direct URL only. The incident and presentation pages use a separate layout without the public advertising, behavior tracking or smart-link components.
- The Preview and Publish actions are separate. A credential is bound to its permitted audiences. Remove or suspend it to stop new access. A previously delivered chapter or screenshot cannot be remotely erased. The deck is loaded once per page load and there is no background polling.
- Review the 64 district labels and 507 administrative units with pilot coordinators. Scope grants to the narrowest approved geography. Area totals are reported observations. A large volume can justify review, but only an authorized source can establish an official finding. Unknown geography is rejected for correction. The present form does not create an unmapped report.
- Run the staff workflow in staging and agree on referral destinations and retention holds before admitting residents. The pilot calculates aggregates from indexed records when requested. Benchmark the intended data volume, monitor database time, and investigate any query exceeding the service targets. Production response times have not been established.
- The clinical illustration is confined to the government experience. Patient identifiers in the demo do not authorize clinical access or dispatch email. Before activating a real integration, establish individual clinician credentials with strong authentication, registration and practice checks, revocation, a patient grant or documented eligible assignment, time-bound visit access, signing, corrections and duplicate-safe delivery. Test the doctor workspace and the patient timeline with a supervised synthetic visit. Confirm the security review and perform a complete two-database restoration exercise before setting a release date.
- For the mobile release, use the same server rules for the five destinations shown in the demo. Discover uses directory filters and pagination. Alerts requires device registration, opt-in delivery and session revocation. Medical requires protected downloads and an audit trail. Community uses the incident APIs and approved areas. Account uses the existing availability and privacy settings. Use platform key storage, explicit permissions and opt-in access for any offline content. A native app and device-specific testing are separate deliverables.
- The institutional data tables are foundations only. The presentation does not publish commercial placements, write sample metrics to the platform, charge for a package, change directory ranking, or send emergency messages. Any active partner campaign requires a separate release and review.
