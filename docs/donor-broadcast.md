# BloodNet Emergency Donor SMS

Open Explore your community on a public donor page. Signed-in users can also review requests and manage consent in that modal. Choose the blood group, type the hospital name and area, and confirm a building-level address. Enter and verify a callback number, pick a fixed template, and review coverage. Hospital names identify a destination for matching. Hospital teams have no approval step.

Live Site Controls has a switch for Global and for each country. Global entry requires both the Global and country settings. Global and Bangladesh default to enabled when the sandbox is available. India, Pakistan, Nepal and USA default to disabled and show an interactive English preview after enabling. `EMERGENCY_SMS_MODE=disabled` disables new compositions. Signed-in users with history or active consent can still access those records in the public modal when SMS is disabled.

## Test operations

Deploy the additive migration. On an isolated environment run `npm run worker:emergency-sms` and enable Emergency Donor SMS. Bangladesh shows its three Bengali SMS bodies inside an English interface. The simulated OTP is visible in the test UI and proves only that the sandbox challenge flow works. It does not verify control of a real phone. Use synthetic accounts and data. The test receipt shows the proposed ৳35 price and an actual charge of ৳0.

Coverage uses eligible opted-in test accounts with confirmed service points up to 5 km away. This is straight-line distance from the chosen hospital address. Test coverage is an aggregate count and exposes no donor identities. The worker rechecks coverage before simulating dispatch. A global or country switch can stop pending requests within its scope. The admin operations page lists recent simulations and read-only legacy requests. Expired challenges and unused quotes are cleared by the worker.

## Live launch requirements

Live OTP, merchant checkout, real SMS delivery, transaction reconciliation and refunds require provider integration. Before rollout, confirm BloodNet's bKash Online Business merchant settlement, obtain the account-specific payment and refund API contract, and choose an approved SMS provider with sender, template, OTP and delivery receipt support. Implement and test a separate live consent and number verification flow. Sandbox OTP proofs and consent must never be promoted to live authorization. Keep live unavailable until signed or independently verified callbacks, idempotent charge and dispatch, all-failed refunds and reconciliation pass controlled tests.
