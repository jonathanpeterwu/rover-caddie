/**
 * ROVER V1 — Single-File Storefront Configuration
 *
 * 1. Create a $49.00 Stripe Payment Link ("Collect phone numbers" = ON) and set its
 *    post-payment redirect URL to:
 *      https://<your-domain-or-github-pages-url>/thank-you.html?session_id={CHECKOUT_SESSION_ID}
 * 2. Paste your Stripe Payment Link URL(s) and 15-digit Meta Pixel ID below.
 *    While `stripeDepositStandardUrl` is empty (""), clicking Reserve opens the
 *    interactive draft reservation modal so you can preview the full funnel locally.
 */
window.ROVER_SITE_CONFIG = {
  brandName: "ROVER V1",
  companyLegalName: "ROVER Golf Robotics",
  supportEmail: "founder@rovercaddie.com",
  founderSmsDisplay: "(415) 890-4312",

  // Paste live Stripe Payment Links here when going live:
  stripeDepositStandardUrl: "",
  stripeDeposit36HoleUrl: "",

  // Paste your Meta Ads Pixel ID (e.g. "123456789012345") before launching ads:
  metaPixelId: "",

  // Pricing & Batch #1 inventory settings:
  depositUsd: 49,
  founderPriceStandardUsd: 1499,
  retailMsrpUsd: 2199,
  extraBatteryPriceUsd: 199,
  extraBatteryRetailUsd: 299,
  batchTotalSlots: 50,
  batchClaimedSlots: 13,
  shipLeadTimeLabel: "6 Weeks"
};

// Shared Meta Pixel loader + event dispatcher (safe in both draft & production)
(function initRoverAnalytics() {
  var cfg = window.ROVER_SITE_CONFIG || {};
  window.roverPixelLog = window.roverPixelLog || [];

  if (cfg.metaPixelId && !window.fbq) {
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = "2.0";
      n.queue = [];
      t = b.createElement(e);
      t.async = true;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    window.fbq("init", cfg.metaPixelId);
  }

  window.roverTrack = function (eventName, params, options) {
    var entry = {
      event: eventName,
      params: params || {},
      options: options || {},
      ts: new Date().toISOString()
    };
    window.roverPixelLog.push(entry);
    if (typeof window.fbq === "function") {
      if (options && options.eventID) {
        window.fbq("track", eventName, params || {}, { eventID: options.eventID });
      } else {
        window.fbq("track", eventName, params || {});
      }
    }
  };
})();
