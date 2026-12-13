# ROVER V1 — Google Sheets Lead-Capture Setup (60 Seconds)

The live lead spreadsheet is already created and formatted with `Leads` and `Summary` tabs:
- **Spreadsheet:** [ROVER V1 — Founders Batch #1 Priority Leads](https://docs.google.com/spreadsheets/d/1Gy4G1JapnHQwBi0fF2xIoRPOQ4_gGbgwCWI8WXRChXE/edit)

## Deploy the Webhook

1. Open the spreadsheet above and click **Extensions → Apps Script**.
2. Replace the default `Code.gs` contents with [`lead_webhook.gs`](./lead_webhook.gs).
   - *(Optional)* Set `NOTIFY_EMAIL` to your email address if you want instant email alerts on every new reservation.
3. Click **Save** (Cmd/Ctrl+S), then **Deploy → New deployment**.
4. Select **Web app** (gear icon), and set:
   - **Description:** `ROVER V1 Lead Webhook v1`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Click **Deploy**, authorize the script when prompted, and copy the **Web app URL** (ends in `/exec`).
6. Open [`../config.js`](../config.js) and paste the URL into `leadWebhookUrl`:
   ```js
   leadWebhookUrl: "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec",
   ```
7. Commit and push to `main` (GitHub Pages deploys automatically in ~25 seconds).

## Smoke Test

- **Health check (GET):** Open your `/exec` URL in a browser — it returns `{"ok":true,"service":"rover-v1-lead-webhook",...}`.
- **End-to-end (POST):** Submit a test reservation on the live storefront — a new row appears in `Leads` within ~1 second and `Summary` KPIs update automatically.
