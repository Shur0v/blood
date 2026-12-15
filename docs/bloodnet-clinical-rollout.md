# BloodNet clinical rollout for Bangladesh

The first release covers private records and prescriptions after existing in-person appointments. BloodNet administrators approve clinicians and practice assignments in **Medical operations → Bangladesh clinical verification**. Record the reference to the registration check, verified facility, and any government affiliation separately. Assign each clinician to every approved practice individually. A government assignment applies only to that practice and expires independently.

Use the [BM&DC registration service](https://verify.bmdc.org.bd/) to check clinician registration and the [DGHS Facility Registry](https://hris.mohfw.gov.bd/public/facility-registry/) to confirm facility details. Confirm the specific practice assignment and any government affiliation with the relevant institution.

## Patient workflow

- During the visit, the patient gives the doctor their current BloodNet patient ID. The doctor verifies identity and permission in person. The ID identifies a profile and has no authority to open its records.
- A verified government assignment can read both sections during an authorized visit. Other verified doctors need the patient to grant Reports, Prescriptions, or both for that visit. The patient can end access. Each visit expires after four hours.
- In **Medical records → Doctor access and visit permissions**, patients can view doctors' names, registration numbers, verified practice, and recorded opens. Each section and file is recorded once per visit. The displayed visit count measures distinct visits with record access.
- Email contains a sign-in link to the new prescription. The download endpoint verifies that the signed-in patient owns it. Reports and prescriptions never appear in the public directory.

## Prescribe.site server integration

Use `POST /api/integrations/clinical-visits` with the server-only BloodNet API key in `Authorization: Bearer …` and an ES256 JWT in `X-BloodNet-Clinician-Assertion`. The JWT must name the signed-in clinician as its subject, have issuer `https://prescribe.site` and audience `bloodnet-clinical`, and expire within two minutes. Store the private signing key on the Prescribe server. BloodNet requires the corresponding public key in `PRESCRIBE_CLINICAL_PUBLIC_KEY`.

| Action | Payload beyond `action` |
| --- | --- |
| `practices` | Returns the clinician’s approved sites, region and assignment IDs |
| `open` | `visit: {patientProfileId, assignmentId, encounterReference, identityConfirmed: true, permissionConfirmed: true}`. Reuse the encounter UUID on retries. |
| `history` | `visitId`, `mode` of `reports` or `prescriptions`, and optional `filters` with `q`, `category`, `from`, `to`, `doctor`, `condition`, `medicine`, or `cursor` |
| `file` | `visitId`, `reportId`, `fileId`. Scope follows the uploaded record type. |
| `prescription` | `visitId`, `prescriptionId` |
| `send` | `visitId` and validated prescription content with a unique external ID. BloodNet supplies the patient, doctor and practice from verified records. To issue a correction, include `correctsPrescriptionId`. |

Prescribe.site must keep responses in its authenticated clinical workflow, avoid logging record content and verify the doctor's active login before signing an assertion. Appointment booking is a later release.

## Deploy BloodNet first

1. Back up the database, managed media and original medical encryption key through the existing recovery workflow. Rehearse recovery with a disposable environment.
2. Deploy the additive schema migration with the normal production deployment script. Preserve the existing medical key. Review application health and the prescription worker.
3. Leave the pilot public key unset for the BloodNet-only deployment. Existing installations using the legacy shared-key delivery API retain compatibility during that window. The legacy API closes when the pilot public key is configured.
4. Once the Prescribe server is integrated, rehearse multiple practices, patient scope, blocking and revocation, prescription delivery and the authenticated email link with synthetic accounts. Verify clinician and site evidence before opening the pilot.
5. Measure database and user-facing p95 for the initial donor view, pagination and medical history against a production-shaped fixture. Measure under load before making performance claims.

## Security and public coverage

The medical ciphertext uses AES-256-GCM and is bound to the patient and record. Protect the original key outside the database and preserve it with the recovery materials. Versioned key rotation needs coordinated changes to the backup manifest and restore verification. Post-quantum transport and managed key rotation require their own security and recovery review.

The canonical public explanations are `/about`, `/countries`, and `/statistics`. The statistics and site-state endpoints disclose aggregate recorded coverage. Community contacts have a separate count. A bulk enrollment record remains an individual directory entry until the donor completes email and phone verification to claim an account. Search engines and AI assistants choose which public sources to retrieve and cite.
