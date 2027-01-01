# Bangladesh organic SEO pilot implementation

The second plan establishes a staged 90-day experiment. This record supplements
the initial [technical audit](organic-seo-implementation.md). Source inventory:
31 December 2026, 1,690 sets including ten cross-country cases. The
[review worksheet](organic-seo-url-review.csv) preserves every supplied set, its
alternatives and fields for review evidence. All decisions begin pending.

## Production evidence

On 31 December UTC, a read-only transaction counted distinct active registered
and manual listing IDs across primary and service cities. It compared the Dhaka
O-negative legacy city scope against the Bangladesh-qualified scope without
exporting IDs, names or numbers.

| Scope | Active individual listings |
| --- | ---: |
| Dhaka, Bangladesh | 1,720 |
| Dhaka, Bangladesh O-negative | 77 |
| Dhaka unqualified O-negative | 77 |
| Chattogram, Bangladesh | 672 |
| Chittagong, Bangladesh | 1 (AB-negative) |
| Cumilla, Bangladesh | 334 |
| Dhaka, India | 1 (O-positive) |

The two Dhaka O-negative listing sets had zero differences in either direction.
Both routes use the regional search experience with the selected blood group.
This establishes record-set equivalence at the time of the audit. Google-selected
canonical, historic clicks, backlinks, current consent and usability still need
review before choosing a permanent destination. Chittagong and Chattogram
have distinct listing sets and Dhaka O-positive has a cross-country collision.
Do not merge those records or switch routes based solely on a spelling or count.

## Engineering delivery

- The homepage renders its recorded individual count from the server or a
  visibly unavailable state, with no animated provisional zero. Its default
  heading and text explain donor discovery and confirm-availability guidance.
  The search controls precede the counter. The existing CMS overrides remain
  supported and must be reviewed for content quality.
- Country-qualified location pages provide a jump to the search, group links
  and area navigation beneath the donor results. Legacy country collisions
  display explicit country choices. Established rare-group pages in the three
  pilot cities remain usable if a group temporarily empties, with noindex in
  that state and matching-group controls preserved.
- Donor cards no longer persist names or phone numbers in browser local storage.
  Legacy cache keys are cleared. The server count can still be recovered via
  the aggregate public site-state feed during a donor API error.
- Initial-result summaries indicate exact city/group matches and separately
  warn when the batch includes other locations. Contact attempts are measured
  only when a returned individual entry matches the original city, country and
  requested group. This is an interaction measure, not a completed call.
- The additive OrganicPilotDaily/OrganicPilotReceipt database migration supports
  privacy-minimized first-party metrics. The endpoint accepts only a random
  short-lived session token, opaque pilot page key and one of five known events.
  It stores daily counts and server-HMAC deduplication receipts that expire
  after two days on subsequent event requests. No raw query, referrer,
  coordinates, phone number, donor or patient ID is transmitted by this tracker.
  Google referrer classification is a proxy for organic acquisition, and paid
  identifier links are excluded. Direct and partner traffic are excluded from
  these particular pilot measures. The existing general site analytics requires
  a separate privacy review. The migration must be applied on a test database
  and verified with dummy data before production rollout.
- The 28-day scorecard suppresses cells below ten sessions. Empty and API error
  sessions are counted separately and the emergency landing-only page is
  excluded from directory conversion denominators.

## Evidence and monitoring commands

Run from the project directory with Linux or Windows Node 22. The following
Search Console export requires a read-only authorized service-account JSON
file supplied through GOOGLE_SEARCH_CONSOLE_CREDENTIALS_FILE. Use the last
fully reported Pacific date for Google and an output path outside Git.
The report contains potentially sensitive search queries, so keep it private.

    node scripts/export-search-console.mjs YYYY-MM-DD /private/gsc-report.json

The exporter collects final 7-day, previous/latest 28-day, and 90-day web
performance, property and Bangladesh totals, pages, device/country breakdown,
disclosed non-brand query/page pairs, and mobile query/page pairs. It also
retrieves sitemap status and indexed inspection status for the six core
comparison URLs. The Search Console UI remains necessary for indexing reason
totals, manual actions, security, crawl statistics, links, live URL testing and
CWV. No credentials were configured in the inspected production environment,
and none were available in the development checkout.

    node scripts/audit-organic-seo.mjs /private/public-route-check.json
    node scripts/organic-pilot-scorecard.mjs YYYY-MM-DD

The scorecard requires a database with the migration applied and a complete UTC
end date. Because Google uses Pacific dates, compare periods with explicitly
documented date boundaries. The API export does not establish the observation
period's completeness by itself. Check Google reporting dates first.

## Release gates and remaining work

1. Verify the 20 consented listings per city with staff and review removals.
2. Retrieve Search Console data, including all indexing reasons, and inspect
   competing URLs. Complete the worksheet using this evidence and confirm the
   pilot and unchanged comparison set. Preserve existing rare-group URLs.
3. Validate the migration and privacy-minimized event sequence on a disposable
   database, build and verify the public HTML and HTTP routes on an isolated
   production-equivalent server, and conduct the ten mobile usability trials.
4. Choose the Dhaka O-negative destination only after the evidence is complete.
   Version the single explicit mapping and reversal, synchronize internal
   links, sitemap, sharing and canonical signals. Verify final 200 and exact
   filters. No production redirect was activated in this branch.
5. Review 28 complete post-release days before any wider mapping. Apply the
   requested minimum evidence thresholds, measure both original and destination
   URLs together, and defer when data is sparse. The remaining 1,690-set
   decisions, verified outreach, mobile field tests, Bangla reviewer and
   translation decision, and day-60/day-90 results remain open.
6. Revert the implementation commit to roll back app behavior. The two additive
   analytics tables can remain unused during rollback. Retain their aggregates
   for review and remove only with a separate approved migration if appropriate.

Official API references:
- https://developers.google.com/webmaster-tools/v1/searchanalytics/query
- https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect

## Verification record

- The public release audit passed against the existing production release for
  all 20 priority pages and eight reserve pages. This is a baseline for
  comparison once the candidate is running.
- The focused suite covers SEO, donor discovery and ordering, security, and
  pilot event classification. A temporary PostgreSQL transaction using the
  new table and index definitions checked upserts, duplicate suppression and
  expiry. The transaction was rolled back without persistent schema changes.
- To check a release candidate, point SEO_TEST_BASE_URL at its isolated server
  and run node scripts/audit-organic-seo.mjs --strict. It returns a nonzero
  status for missing priority metadata, noncanonical destinations, invalid
  sitemap responses, duplicate priority titles or broken reserve routes.
- Keep outreach contacts and any private donor consent evidence in the existing
  staff workflow. Use the worksheet for route decisions and record aggregate
  results only. Try the empty, API failure and refused contact states with dummy
  records during the mobile trial.
