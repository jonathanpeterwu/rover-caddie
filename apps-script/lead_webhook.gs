/**
 * ROVER V1 — Google Apps Script Lead-Capture Webhook
 *
 * Bound to spreadsheet:
 *   "ROVER V1 — Founders Batch #1 Priority Leads"
 *   https://docs.google.com/spreadsheets/d/1Gy4G1JapnHQwBi0fF2xIoRPOQ4_gGbgwCWI8WXRChXE/edit
 *
 * Accepts POST JSON payloads (sent as text/plain;charset=utf-8 or application/json)
 * from `roverSubmitPriorityLead()` in `config.js`:
 *   { res_id, name, email, phone, bag, extra_battery, utm_campaign, ts }
 *
 * Deploy as Web App:
 *   Execute as: Me
 *   Who has access: Anyone
 * Then paste the `/exec` URL into `window.ROVER_SITE_CONFIG.leadWebhookUrl` in `config.js`.
 */

var LEADS_SHEET_NAME = "Leads";
var FOUNDER_PRICE_STANDARD_USD = 1499;
var EXTRA_BATTERY_PRICE_USD = 199;

// Optional: set to your email (e.g. "founder@rovercaddie.com") to get instant lead alerts.
// Leave "" to disable email notifications.
var NOTIFY_EMAIL = "";

/**
 * Prevent spreadsheet formula injection (=, +, -, @, tab, CR) on untrusted strings.
 */
function sanitizeCell_(value) {
  var s = String(value == null ? "" : value).trim();
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

/**
 * Health check endpoint (GET /exec) so you can verify deployment in a browser.
 */
function doGet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(LEADS_SHEET_NAME);
  var leadCount = sheet ? Math.max(0, sheet.getLastRow() - 1) : 0;
  return ContentService
    .createTextOutput(JSON.stringify({
      ok: true,
      service: "rover-v1-lead-webhook",
      sheet: LEADS_SHEET_NAME,
      leads_recorded: leadCount
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Lead ingestion endpoint (POST /exec).
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var data = JSON.parse(raw);

    var email = sanitizeCell_(data.email);
    if (!email) {
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: "missing_email" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var extraBattery = Boolean(data.extra_battery);
    var estPrice = FOUNDER_PRICE_STANDARD_USD + (extraBattery ? EXTRA_BATTERY_PRICE_USD : 0);
    var ts = sanitizeCell_(data.ts || new Date().toISOString());
    var resId = sanitizeCell_(data.res_id || "");
    var name = sanitizeCell_(data.name || "");
    var phone = sanitizeCell_(data.phone || "");
    var bag = sanitizeCell_(data.bag || "manual_push");
    var utm = sanitizeCell_(data.utm_campaign || "direct");

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(LEADS_SHEET_NAME) || ss.getSheets()[0];

    sheet.appendRow([
      ts,
      resId,
      name,
      email,
      phone,
      bag,
      extraBattery ? "Yes" : "No",
      estPrice,
      utm,
      "New",
      ""
    ]);

    if (NOTIFY_EMAIL) {
      try {
        MailApp.sendEmail({
          to: NOTIFY_EMAIL,
          subject: "[ROVER V1] New Priority Reservation: " + (name || email) + " ($" + estPrice + ")",
          body: [
            "New ROVER V1 Founders Batch #1 Priority Reservation",
            "---------------------------------------------------",
            "Reservation ID : " + (resId || "(none)"),
            "Name           : " + name,
            "Email          : " + email,
            "Phone          : " + phone,
            "Current Setup  : " + bag,
            "Extra Battery  : " + (extraBattery ? "Yes (+$199)" : "No"),
            "Est. Price     : $" + estPrice,
            "UTM Campaign   : " + utm,
            "Timestamp (UTC): " + ts,
            "",
            "Sheet: " + ss.getUrl()
          ].join("\n")
        });
      } catch (mailErr) {
        // Never fail lead recording if MailApp quota is hit
        Logger.log("Notification email failed: " + mailErr);
      }
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, res_id: resId }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
