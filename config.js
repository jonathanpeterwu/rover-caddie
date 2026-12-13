/**
 * ROVER V1 — Single-File Storefront Configuration
 *
 * Modes (`checkoutMode`):
 *   - `"priority_waitlist"` (Default while `stripeDepositStandardUrl === ""`):
 *       Shows "$0 Free Priority Reservation Today" (locks $1,499 Batch #1 Founder pricing,
 *       $700 off $2,199 MSRP, zero card required today, pay only after Week-6 bench video).
 *       Saves leads locally, optionally POSTs JSON to `leadWebhookUrl`, and fires a
 *       deduplicated Meta Pixel `Lead` event on `thank-you.html`.
 *   - `"stripe_deposit"` (Auto-enabled as soon as `stripeDepositStandardUrl` starts with `"https://"`):
 *       Restores "$49 refundable deposit today" CTAs, routes directly to Stripe Checkout with
 *       UTM `client_reference_id`, and fires a deduplicated Meta Pixel `Purchase` ($49.00)
 *       event on `thank-you.html?session_id={CHECKOUT_SESSION_ID}` when `cs_...` is present.
 */
window.ROVER_SITE_CONFIG = {
  brandName: "ROVER V1",
  companyLegalName: "ROVER Golf Robotics",
  supportEmail: "founder@rovercaddie.com",
  founderSmsDisplay: "(415) 890-4312",

  // Checkout mode: defaults to "priority_waitlist" when stripeDepositStandardUrl is "",
  // and automatically switches to "stripe_deposit" once stripeDepositStandardUrl starts with "https://"
  checkoutMode: "priority_waitlist",

  // Paste live Stripe Payment Links here anytime to flip $49 deposit checkout back ON:
  stripeDepositStandardUrl: "",
  stripeDeposit36HoleUrl: "",

  // Live webhook URL (Render rover-caddie-leads; optionally forwards to Google Apps Script):
  // Payload: {res_id, name, email, phone, bag, extra_battery, utm_campaign, ts}
  leadWebhookUrl: "https://rover-caddie-leads.onrender.com/lead",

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

// Resolve active checkout mode ("stripe_deposit" iff stripeDepositStandardUrl starts with "https://")
window.roverResolveCheckoutMode = function (cfgOverride) {
  var c = cfgOverride || window.ROVER_SITE_CONFIG || {};
  var stdUrl = String(c.stripeDepositStandardUrl || "").trim();
  if (stdUrl.indexOf("https://") === 0) {
    return "stripe_deposit";
  }
  return "priority_waitlist";
};

// Persist priority reservation lead locally + optionally POST JSON to `leadWebhookUrl`
window.roverSubmitPriorityLead = function (leadRecord) {
  var cfg = window.ROVER_SITE_CONFIG || {};
  var payload = {
    res_id: String(leadRecord.res_id || "").trim(),
    name: String(leadRecord.name || "").trim(),
    email: String(leadRecord.email || "").trim(),
    phone: String(leadRecord.phone || "").trim(),
    bag: String(leadRecord.bag || "manual_push"),
    extra_battery: Boolean(leadRecord.extra_battery),
    utm_campaign: String(leadRecord.utm_campaign || "direct"),
    ts: leadRecord.ts || new Date().toISOString()
  };

  try {
    var existing = JSON.parse(window.localStorage.getItem("rover_priority_leads") || "[]");
    if (!Array.isArray(existing)) existing = [];
    existing.push(payload);
    window.localStorage.setItem("rover_priority_leads", JSON.stringify(existing));
    window.localStorage.setItem(
      "rover_last_reservation",
      JSON.stringify({
        res_id: payload.res_id,
        payload: payload
      })
    );
  } catch (e) {}

  var webhook = String(cfg.leadWebhookUrl || "").trim();
  if (!webhook || typeof window.fetch !== "function") {
    return Promise.resolve({ storedLocal: true, webhookSent: false });
  }

  var bodyJson = JSON.stringify(payload);
  var isAppsScript = webhook.indexOf("script.google.com") !== -1;

  var sendNoCors = function () {
    return window
      .fetch(webhook, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: bodyJson,
        keepalive: true
      })
      .then(function () {
        return { storedLocal: true, webhookSent: true };
      })
      .catch(function () {
        return { storedLocal: true, webhookSent: false };
      });
  };

  var reqPromise = isAppsScript
    ? sendNoCors()
    : window
        .fetch(webhook, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json"
          },
          body: bodyJson,
          keepalive: true
        })
        .then(function () {
          return { storedLocal: true, webhookSent: true };
        })
        .catch(sendNoCors);

  var timeoutPromise = new Promise(function (resolve) {
    setTimeout(function () {
      resolve({ storedLocal: true, webhookSent: "timeout_keepalive" });
    }, 850);
  });

  return Promise.race([reqPromise, timeoutPromise]);
};

// Shared Meta Pixel loader + event dispatcher (safe in both draft & production)
(function initRoverAnalytics() {
  var cfg = window.ROVER_SITE_CONFIG || {};
  cfg.effectiveCheckoutMode = window.roverResolveCheckoutMode(cfg);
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
