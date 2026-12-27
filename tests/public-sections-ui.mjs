// Run with tsx tests/public-sections-ui.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost", pretendToBeVisual: true });
for (const name of ["window", "document", "Element", "HTMLElement", "SVGElement", "Node", "Event"]) {
  globalThis[name] = dom.window[name];
}
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
globalThis.self = window;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

const { default: React, act, createElement: h } = await import("react");
globalThis.React = React;
const { PathnameContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime.js");
const { createRoot } = await import("react-dom/client");
const require = createRequire(import.meta.url);
require.extensions[".css"] = module => { module.exports = {}; };
const { HomepageContentProvider } = require("../src/components/HomepageContentContext.tsx");
const { default: About } = require("../src/components/AboutBloodNet.tsx");
const { default: FAQ } = require("../src/components/FaqSection.tsx");
const { default: Community } = require("../src/components/SocialMedia.tsx");
const { default: Contact } = require("../src/components/ContactUsSection.tsx");
const { publishAdsRuntime } = require("../src/components/usePublicAds.ts");
const { refreshPublicNetwork } = require("../src/components/usePublicNetwork.ts");

const telegram = "https://t.me/example";
let listings = 123;
let submission, resolveSubmission;
globalThis.fetch = async (url, options) => {
  const ok = data => Response.json({ success: true, data });
  switch (url) {
    case "/api/public/faqs":
      return ok(["first", "second"].map(id => ({ id, question: "Question " + id, answer: "Answer " + id })));
    case "/api/public/platform-stats": return ok({ publicNetwork: { totalListingCount: listings } });
    case "/api/public/ads-settings": return ok({ adsRuntimeEnabled: false, adUnits: [] });
    case "/api/public/policy-content": return ok({ joinCommunityTelegramUrl: telegram, joinCommunityTitle: "Connect locally" });
    case "/api/public/contact":
      submission = options;
      return new Promise(resolve => { resolveSubmission = resolve; });
    default: throw Error("Unexpected endpoint " + url);
  }
};

const root = createRoot(document.getElementById("root"));
const find = selector => document.querySelector(selector);
const copy = { aboutTitle: "Our network", faqTitle: "Your questions" };
let terms = false;
await act(async () => root.render(h(PathnameContext.Provider, { value: "/" },
  h(HomepageContentProvider, { value: { copy, hiddenSections: [] } },
    h(About, { onTermsClick: () => { terms = true; } }), h(FAQ), h(Community), h(Contact)
  )
)));

assert.equal(find("#about-bloodnet-title").textContent, copy.aboutTitle);
find('[aria-labelledby="about-bloodnet-title"] button').click();
assert.equal(terms, true);
assert.equal(find("#faq-heading").textContent, copy.faqTitle);
const first = find("#faq-question-first"), second = find("#faq-question-second");
const answer = button => document.getElementById(button.getAttribute("aria-controls"));
assert.equal(first.getAttribute("aria-expanded"), "false");
await act(async () => first.click());
assert.equal(answer(first).getAttribute("aria-hidden"), "false");
assert.equal(answer(first).textContent, "Answer first");
await act(async () => second.click());
assert.equal(answer(first).getAttribute("aria-hidden"), "true");
assert.equal(second.getAttribute("aria-expanded"), "true");
await act(async () => second.click());
assert.equal(answer(second).getAttribute("aria-hidden"), "true");

const panel = find('[aria-labelledby="community-heading"]');
assert.ok(panel.textContent.includes("Connect locally"));
assert.equal(panel.querySelector("a").href, telegram);
assert.equal(panel.querySelector("a").target, "_blank");
assert.ok(panel.textContent.includes("123 donor listings worldwide"));
listings++;
await act(async () => refreshPublicNetwork());
assert.ok(panel.textContent.includes("124 donor listings worldwide"));
const unit = { id: "demo", adType: "iframe_banner", placement: "community_image_slot",
  scriptSrc: "/mock.js", bannerKey: "sample", bannerHeight: 250, bannerWidth: 300 };
await act(async () => publishAdsRuntime({ adsRuntimeEnabled: true, adUnits: [unit] }));
assert.ok(panel.querySelector("[data-bloodnet-community-image-ad]"));
assert.ok(panel.textContent.includes("124 donor listings worldwide"));
await act(async () => publishAdsRuntime({ adsRuntimeEnabled: false, adUnits: [] }));
assert.ok(panel.querySelector("img"));
assert.ok(!panel.querySelector("[data-bloodnet-community-image-ad]"));

const email = find("#contact-email"), message = find("#contact-message");
const send = find('[aria-labelledby="contact-heading"] button');
const fill = (field, value) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
});
await fill(email, "sample@example.com");
await fill(message, "Please help https://example.org");
await act(async () => send.click());
assert.equal(submission.method, "POST");
assert.deepEqual(JSON.parse(submission.body), { email: "sample@example.com", message: "Please help", website: "" });
assert.equal(send.disabled, true);
await act(async () => resolveSubmission(Response.json({ success: false, message: "Retry" })));
assert.equal(find("[aria-live]").textContent, "Retry");
assert.equal(send.disabled, false);
assert.equal(message.value.trim(), "Please help");
await act(async () => send.click());
await act(async () => resolveSubmission(Response.json({ success: true })));
assert.equal(find("[aria-live]").textContent, "Message sent.");
assert.equal(email.value, "");
assert.equal(message.value, "");
await act(async () => root.unmount());
dom.window.close();
console.log("Passed copy overrides, terms, accordion, community settings, live counts, ad slot and contact states.");
