# Social and news telemetry setup

The scheduled `SocialTelemetry` workflow reads Google News RSS, not social platforms. Its article mentions and estimated topic scores are separate from the dashboard's public social hashtag tracker; news articles are never counted as social posts.

## 1. Deploy the Google Apps Script bridge

Open the target Google Sheet, choose **Extensions → Apps Script**, and replace the editor contents with [`automation/google_apps_script.gs`](./automation/google_apps_script.gs). Save the project.

In Apps Script **Project Settings → Script Properties**, add:

- Property: `SYNC_TOKEN`
- Value: generate a long random token and keep it private

Deploy as a **Web app**, executing as yourself, with access set to **Anyone**. Copy the deployment URL. The read endpoint returns only the telemetry data; writes require the token.

When changing the Apps Script later, saving the editor is not enough to update the live web app. Open **Deploy → Manage deployments**, edit the web app deployment, select **New version**, and deploy it. Keep the same deployment URL in the GitHub secret.

## 2. Configure GitHub Actions

In the repository's **Settings → Secrets and variables → Actions**, configure:

- `PRIVILEGE`: the deployed web app URL
- `KUVHURA`: the same token stored as `SYNC_TOKEN`

The workflow maps these secrets to the publisher's `GOOGLE_SHEETS_WEB_APP_URL` and `GOOGLE_SHEETS_WEB_APP_TOKEN` environment variables. It uses only Python's standard library, so no dependency installation is needed. The scheduled workflow is [`.github/workflows/telemetry_sync.yml`](./.github/workflows/telemetry_sync.yml). It runs every 30 minutes and can also be started with **Actions → KUVHURA Live Social Telemetry Sync → Run workflow**.

## 3. Run the live telemetry stream

The public dashboard is limited to the KUVHURA core summary, Asymmetric Force Equilibrium model, and live Zimbabwe trending telemetry. The core indicators are model summary values, not live measurements. The telemetry is sampled from recent public posts matching Zimbabwe; it is not a platform-wide or global ranking.

Start the Render-compatible WebSocket and health service from the repository root:

```sh
python -m pip install -r requirements.txt
python stream_server.py
```

The HTTP server starts before fetching telemetry, so `/health` can answer while public feeds are waking up. The service sends a loading status immediately to new WebSocket clients, collects the latest social snapshot using the shared Python telemetry collector in `server.py`, then broadcasts JSON updates every 60 seconds. This keeps the stream independent of the separately deployed Node.js backend. Open `index.html` locally to connect to `ws://localhost:8765`. In GitHub Codespaces, forward port `8765` and open the dashboard; the page detects the forwarded hostname. For other hosted setups, use `?ws=wss://YOUR-STREAM-SERVICE.onrender.com/`. `PORT` takes precedence over `STREAM_PORT` when supplied by Render.

The dashboard's Political Economy Time Series & Forecasts panel accepts `forecast_report` packets and polls `/api/forecast` on configured backends. The Python stream publishes `trending_telemetry` packets and also serves forecasts through its HTTP endpoint. Forecasts depend on available historical data and backtests; unavailable targets are identified rather than synthesized. The optional ZIMSTAT catalog reports its own availability and does not prevent other forecast targets from being returned if it fails.

The service responds to health checks at `/health` and `/` (including `HEAD` probes), and accepts WebSocket upgrades at `/`. The Render Blueprint in [`render.yaml`](./render.yaml) uses `python stream_server.py` as the Python service start command. Render's injected `PORT` is used automatically.

The service also exposes `GET /api/timeline` as a CORS-enabled JSON endpoint and adds the same `dualEngineTimeline` object to each `trending_telemetry` WebSocket packet. The seven initial timeline entries are illustrative seed values, not verified historical measurements. New entries are calculated only when a live social-post sample is available: `social_volume` is the sampled-post count, while `engagement_score_proxy` is the sum of latest hashtag mentions. Hashtag mentions are not actual engagement counts. RSS/Google Sheets news telemetry does not update this social timeline. The Bayesian signal thresholds (80 posts or 1,200 mention-proxy units) and three-state Markov transition matrix are experimental assumptions, not empirically calibrated forecasts. Same-day refreshes are recalculated from that day's baseline rather than repeatedly applying the same evidence. Timeline state is in memory and resets to the illustrative seed entries after a service restart.

The timeline's experimental Fragility State Index is calculated as `0.40 × (100 − Φ) + 0.35 × projected crisis risk + 0.25 × macro stress proxy`. It is only updated when the current social sample and all three latest World Bank indicators are available without fallback. The macro stress proxy is explicitly not measured volatility: it uses the experimental scaling `0.50 × clamp(inflation / 2, 0, 100) + 0.30 × clamp(debt/GNI, 0, 100) + 0.20 × clamp((10 − GDP growth) × 5, 0, 100)`. The UI withholds live FSI when sourced macro inputs are missing, marks seed FSI as illustrative, and shows its threshold band (stable ≤25, latent ≤50, accelerated ≤75, acute >75). These thresholds and scaling are uncalibrated model assumptions, not validated forecasts or emergency guidance.

The structural telemetry page's `Φ_struct` is calculated from the structural model parameters; it must not use the Bayesian timeline's `Φ_bayes` as a fallback. `Φ_bayes` is a separate posterior based on sampled social signals, and a forecast/backtest is not a current reading. If structural model inputs are unavailable, the structural page displays no score rather than substituting another metric or a static placeholder.

The home page's Live Telemetry Highlights card also uses `Φ_struct` from `/api/model/live-parameters`, independently of the crisis-risk timeline and simulator what-if settings. It shows `--` if the model response is unavailable or has no numeric structural estimate. The estimate can include baseline and proxy inputs and is not a direct measurement.

The home Bayesian/Markov panel refreshes through `/api/timeline` about one minute after each combined timeline and social refresh completes. It identifies the timeline server and social aggregate timestamp, marks samples older than five minutes or with invalid timestamps as stale, and marks delayed or failed requests as potentially stale. Timeline packets from the separate forecast stream do not overwrite the HTTP timeline; endpoint fallbacks can still change the server, which is shown in the status. The chart and table may include explicitly identified illustrative seeds, but change summaries compare only recorded daily snapshots and require at least two. Today's snapshot is replaced as inputs refresh, not appended as intraday history. Bayesian Φ can remain at its 5–95 clamp or stay unchanged while counts remain on the same side of the binary threshold; the Markov projection uses the previous day's baseline. Cached social feeds and historical macro and document inputs can also keep values unchanged. These are experimental estimates, not continuous measurements.

The home trajectory includes the macro stress proxy and Treasury fiscal risk alongside the other timeline indicators, and the daily log includes Treasury when saved in that day's snapshot. Missing values are not backfilled from the current KPI or portal cache. In radar view, the latest series uses one date and unavailable values are omitted; window means use only available values and may cover different numbers of days.

The timeline also records the structural model's `Φ_struct` and calculation time when a daily social snapshot is collected. It uses the same model as the structural highlight, including any baseline and proxy inputs; it is not the Bayesian posterior. Older dates without a saved value remain blank, and a same-day collection failure preserves the last recorded structural value and its calculation time. The unbounded structural ratio has a separate chart axis and is omitted from radar; 3D cannot combine it with the other indicators.

The highlights card subscribes to `/api/model/highlight-stream`, which shares one structural model refresh across connected clients approximately every minute, after the previous refresh finishes. It reports the calculation time, social sample time, World Bank observation years where available, and stream interruptions; source caches and publication schedules still limit freshness. The existing model HTTP refresh remains a fallback. Realized Praxis comes only from valid survey responses, not the structural proxy; the browser retries the survey every minute even after an initial failure and reports when it is unavailable. A published sheet can itself lag behind submissions.

The systemic-risk page polls its timeline approximately every minute after each refresh completes and subscribes to the same structural-model stream. It shows structural `Φ_struct` separately from Bayesian `Φ_bayes`, identifies their sources and freshness, and marks disconnected or delayed readings as potentially stale. These are experimental model estimates, not verified real-time measurements; individual feeds, historical indicators and publication schedules still limit freshness. The structural stream uses the configured backend, while the timeline may fall back to another service, identified on the page.

Charts on the home, systemic-risk, structural and EPU dashboards include keyboard-accessible category zoom and navigation (where applicable), a data table, and an optional rotatable 3D view. The 3D depth axis separates series; it is not an extra measurement. Charts with incompatible value axes remain 2D so unlike units are not placed on one scale. Existing filters, source notes and 2D views remain available, including the distinction between recorded and illustrative timeline values. The 3D view loads Plotly from its CDN on demand and requires network access and browser WebGL support; if unavailable, the 2D chart and table remain usable.

When `https://e-portal.parlzim.gov.zw/hansards` (or a configured `HANSARD_PORTAL_URL`) returns indexable parliamentary text (`HTTP 200`), both `stream_server.py` and `server.js` also compute a dependency-free TF-IDF cosine-similarity `hansard_friction` score (`40–100`) and switch live FSI to the 4-factor weights `0.35 × (100 − Φ) + 0.30 × projected crisis risk + 0.20 × macro stress proxy + 0.15 × hansard_friction`. If the portal returns a Cloudflare challenge (`HTTP 403`), you can run a local FlareSolverr container and set `FLARESOLVERR_URL=http://localhost:8191/v1`:

```sh
docker run -d \
  --name=flaresolverr \
  -p 8191:8191 \
  -e LOG_LEVEL=info \
  --restart unless-stopped \
  ghcr.io/flaresolverr/flaresolverr:latest
```

Without a solver or reachable mirror, `hansardStatus` reports `blocked_by_cloudflare` / `unavailable` without fabricating a fallback score.

### Prescriptive Strategic Orientation Engine

The stream evaluates an orientation only when the backend snapshot includes an `orientationInputs` object containing all four finite numeric fields `regime_durability_index`, `realized_praxis_yield`, `parallel_fx_premium`, and `coercive_load`. Each field must already be normalized to 0–100; the engine does not infer, scale, or substitute missing measurements. The social hashtag endpoint currently does not supply these values, so the dashboard normally reports that it is awaiting inputs.

The experimental `heuristic-v1` matrix emits scores from 0–100 for decentralized mutual aid, structural negotiation, and defensive consolidation. Its respective weights are: low Φ (0.20), Yield (0.30), Pr (0.25), and low CL (0.25); Φ (0.30), Yield (0.20), low Pr (0.20), and low CL (0.30); low Φ (0.25), low Yield (0.20), Pr (0.10), and CL (0.45). The highest score is selected, with ties resolved in the listed order. These uncalibrated assumptions are for prototyping and are not validated recommendations.

Each polling cycle writes a structured orientation evaluation to the stream service's operational logs, including an abstention when inputs are missing or invalid. This log is not durable history. To enable evaluations, the telemetry producer must publish the four normalized values in `orientationInputs`; do not repurpose the dashboard's static summary figures or social counts as substitutes.

The separate State Classification output uses the same `orientationInputs` object but requires only `regime_durability_index` and `coercive_load`. It classifies Φ ≥70 as Consolidated Captivity, Φ ≥40 as Protracted Crisis / Fragile State, and lower values as Acute Systemic Failure. Coercive load is validated and recorded in the timeline log but does not affect the threshold choice, matching the supplied classifier logic. Each poll logs either the evaluated timeline record or an explicit abstention/validation result. This prototype classification and its prescription text are unvalidated and should not be treated as operational advice.

## 4. Configure the KUVHURA backend

The Node.js backend samples recent Zimbabwe-matching public posts from Bluesky, three Mastodon instances and Reddit, counts hashtags in that sample, and reports the status and sample size of each feed. The Python WebSocket service broadcasts the backend snapshot to the dashboard. Optional X searches are cached for five minutes and YouTube searches for 15 minutes to respect provider rate limits and quota. The telemetry is not a platform-wide or global ranking. If feeds fail, the dashboard reports that instead of showing synthetic fallback values.

On the Node.js backend, cached results from failed feeds are marked as stale and excluded from fresh sample counts and model updates. The systemic-risk page compares the last two recorded daily sample sizes when available; changes can reflect changing feed coverage rather than changing public opinion.

The Node.js service refreshes its timeline on startup and hourly while running. The Render Blueprint sets `TIMELINE_STORAGE_DIR=/var/data` on the backend, storing daily snapshots in `/var/data/daily_telemetry_snapshots.json` without PostgreSQL. Verify the backend's existing persistent disk is mounted at `/var/data`, then deploy these changes and sync the Blueprint. The Blueprint does not create or resize a disk, and leaves the existing backend plan unchanged. After a successful live sample, check the file in the backend's Render shell:

```sh
ls -lh "$TIMELINE_STORAGE_DIR/daily_telemetry_snapshots.json"
```

The file is created when a live snapshot is first saved; it will not exist before then.

Without `TIMELINE_STORAGE_DIR`, snapshots use the existing private upload directory, which is not durable on Render's ephemeral filesystem unless it is itself on a persistent disk. Only files under the disk mount survive deployments and restarts. A disk is attached to one service and requires a paid Render service; the separate Python stream's timeline remains in memory. A sleeping or stopped service cannot collect a snapshot. Setting a new directory does not automatically move snapshots from the old location.

If the earlier PostgreSQL Blueprint was already synced, removing it from the Blueprint does not necessarily delete the Render database or stop its charges. Check the Render dashboard and retain or export any needed data before separately deleting it.

The systemic-risk chart uses saved snapshots for dates where they exist and displays missing dates as gaps; the optional baseline entries are illustrative, not historical measurements. Existing daily snapshots can be restored from configured storage, but external feeds do not provide the historical model inputs needed to reconstruct missing model readings. No historical readings are fabricated.

To add optional platform feeds, set `X_BEARER_TOKEN` to an authorized X API bearer token with recent-search access and/or `YOUTUBE_API_KEY` to a YouTube Data API v3 key in the Node.js backend environment. Keep both values private; `npm run dev` and `npm start` load values from `.env`. X search access and quotas depend on the X developer plan. YouTube contributes hashtags appearing in recent Zimbabwe-related video titles/descriptions, not a YouTube-wide hashtag trend ranking; its search endpoint has a substantially higher quota cost than ordinary API reads.

On Render, add these as environment variables to the `zimobservatory-backend` service, not the forecast service. After saving the variables, redeploy or restart the backend to load them.

Instagram/Facebook and Threads graph access is permission-scoped; TikTok research APIs are restricted; and WhatsApp has no public hashtag search endpoint. They are not included without a suitable authorized data provider. Counts across sources are sample counts, not comparable audience reach, validated sentiment, or population-wide opinion. Public API delays, quotas and outages can reduce coverage.

The GitHub Actions news-to-Sheets publisher uses `GOOGLE_SHEETS_WEB_APP_URL` and `GOOGLE_SHEETS_WEB_APP_TOKEN`. The Node backend uses the same URL and token to publish accumulated EPU samples.

### Accumulated EPU-style RSS sample

The Node backend runs the Python RSS collector and accumulates dated articles from The Herald, The Chronicle, NewsDay, Daily News, Business Weekly, The Financial Gazette and Zimbabwe Independent in SQLite on its existing persistent disk. It starts another collection 30 minutes after each run completes and deduplicates by outlet, publication date and normalized title. RSS feeds can miss articles, feeds may be unavailable, and collection begins only after setup: counts are **not** complete monthly publication totals or the official Zimbabwe EPU index. Missing outlets have zero sampled articles, not zero published articles. The collector does not crawl sitemaps or backfill historical articles.

By default only RSS titles and snippets are stored and classified using the economy, policy and uncertainty terms in [`epu_telemetry.py`](./epu_telemetry.py). Full-text collection is disabled until you have publisher authorization. Once authorized, set `EPU_FULL_TEXT_AUTHORIZED_HOSTS` on the backend to a comma-separated list of the relevant hosts (`herald.co.zw`, `chronicle.co.zw`, `newsday.co.zw`, `dailynews.co.zw`, `businessweekly.co.zw`, `fingaz.co.zw`, `theindependent.co.zw`). Only listed HTTPS hosts are fetched, subject to their `robots.txt`; inaccessible pages fall back to RSS snippets. Do not configure a host without permission to collect and retain its articles. Existing archived entries are not retroactively enriched.

New articles have an entry in the archive's `article_audit` table, recorded in the same transaction as the article: its ID, collection time, outlet, publication month, scoring scope, RSS origin and EPU classification. Articles archived before this feature have no audit entry; their feed origin cannot be reconstructed. Duplicate articles do not produce additional entries.

An optional `count_sitemap_urls(url, month_prefix)` helper in [`epu_collector.py`](./epu_collector.py) counts URL entries containing a literal `YYYY-MM` in a single sitemap `urlset`; it does not follow sitemap indexes or run during collection. Failures are raised rather than reported as zero. This count can miss URLs without dates in that format and is not used as a publication total or index denominator.

The bridge upserts accumulated counts to a separate **EPU Seven-Outlet Sample** tab. Columns A–O contain `YYYY-MM` and seven EPU/total pairs, in the outlet order above; P–Q contain the sheet update time and methodology version. **EPU Accumulated Sample**, **EPU RSS Sample**, and **Zimbabwe EPU Index** are not overwritten. Existing archived articles remain available, but new outlets have no data before collection begins. Adding outlets changes the sample composition and calibration; the resulting `bbd_zw_v3_seven_outlet_rss` series is not directly comparable to the prior three-outlet series.

To enable the collector:

1. Update and redeploy the Apps Script bridge as described above.
2. Verify the existing backend disk is mounted at `/var/data`. Deploy and sync the Blueprint after reviewing its proposed changes; this configures `EPU_ARCHIVE_DIR=/var/data` on the backend and keeps the forecast service on Free. The backend now runs the collector alongside its existing workload. Arrange backups separately; a disk is not a backup.
3. Set `GOOGLE_SHEETS_WEB_APP_URL` and `GOOGLE_SHEETS_WEB_APP_TOKEN` on **zimobservatory-backend** to the same values used by the GitHub Actions news publisher. The token must remain private. Restart or redeploy the backend. Collection works without these values, but sheet sync reports an error.
4. The backend stores `epu_articles.sqlite3` under `EPU_ARCHIVE_DIR` and serves `GET /api/epu-sample` from the archive. The forecast service forwards that endpoint to the backend using `EPU_SAMPLE_URL`; if it instead has a local `EPU_ARCHIVE_DIR` configured, it continues to use that local archive. Remove an obsolete forecast archive setting only after backing up any data it contains. A failed sheet sync is logged and shown by the API/dashboard; the next collection retries it without deleting the archive.

The API's `pipeline_health` contains the completion time and duration of the last completed collection and sheet-sync attempt, the count of new articles, outlets for which all feeds failed, and whether sheet sync succeeded. Despite the `unavailable_feeds` field name, entries are outlet names, not individual URLs; a successful but empty feed is available. The value is `null` before the first completed run. A collection that aborts before sheet sync leaves the previous health snapshot in place and logs a failure, so check the timestamp as well.

The API computes an experimental BBD-style index over available sample months: each outlet's EPU fraction is divided by its sample standard deviation, available standardized fractions are averaged, and the result is normalized to a sample-period mean of 100. Missing outlet-months are excluded, not treated as zero fractions. An outlet needs at least two observed months with nonzero variation; otherwise it is excluded. Without a usable calibration, the index is unavailable. The 3-month mean requires three consecutive available index values. Both values can change as new articles and months arrive and are not calibrated historical measurements.

Each series row also has an `alert_flag`: `HIGH_UNCERTAINTY` for a sample index of at least 120, `NORMAL` below 120, and `UNAVAILABLE` when the index cannot be calculated. This threshold is an illustrative sample signal, not a validated real-world risk classification.

The `regime` field uses the same illustrative threshold: `ELEVATED_UNCERTAINTY` if the current index is at least 120, otherwise `SUSTAINED_PRESSURE` if the three-month mean is at least 120, or `BASELINE_OR_MODERATE` when neither condition is met. A missing current index is `UNAVAILABLE`; a missing three-month mean cannot establish sustained pressure. These labels do not measure sensitivity.

The optional `attach_spatial_context` helper in [`telemetry_audit.py`](./telemetry_audit.py) adds explicitly supplied locality values to a payload, distinguishing zero from a missing numeric value. It is not automatically attached to EPU results.

### Dedicated telemetry tabs

The backend can sync curated telemetry to new `Telemetry_*` tabs in the same spreadsheet as the survey. First redeploy the updated [`automation/google_apps_script.gs`](./automation/google_apps_script.gs) as a **new web app version**, bound to the intended spreadsheet. Then configure `GOOGLE_SHEETS_WEB_APP_URL` and `GOOGLE_SHEETS_WEB_APP_TOKEN` on the backend, set `TELEMETRY_SHEETS_SYNC=true`, and redeploy or restart it. The URL must use HTTPS on `script.google.com`. The publisher runs 15 seconds after startup and then 30 minutes after each run; it does not run while the backend is stopped. Check backend logs for the result and per-source failures. Do not put the token in the spreadsheet or source code.

The bridge creates these dedicated tabs with the same nine-column header: **Key, Synced At, Metric, Value, Unit, Period, Status, Lineage, Source**. It checks headers and formulas, uses stable keys to upsert, and rejects other tab names. It does not write `Form responses 1`, `Zimbabwe EPU Index`, or `Whistleblower & Corruption Dossier`. Existing `SocialTelemetry` and `EPU Seven-Outlet Sample` publishers continue independently.

| Tabs | Content |
| --- | --- |
| `Telemetry_Executive_Summary`, `Telemetry_Regime_Durability`, `Telemetry_Phi_Praxis` | Latest model parameters, Phi, Praxis and model regime. |
| `Telemetry_EPU_Sample`, `Telemetry_Audit_Log`, `Telemetry_Pipeline_Health` | Monthly sample counts and index, aggregated article-audit counts, EPU run health and publisher source status. The audit tab does not contain article text or individual audit entries. |
| `Telemetry_Depth`, `Telemetry_Spatial`, `Telemetry_ZIMSTAT_Spatial`, `Telemetry_Land` | Depth and legislative records, provincial model indicators, ZIMSTAT spatial quantities and curated land indicators. |
| `Telemetry_Social`, `Telemetry_Dual_Engine` | Social feed and hashtag sample counts, plus timeline indicators; seeded entries retain their illustrative status. Individual posts are not exported. |
| `Telemetry_Treasury`, `Telemetry_Parliament`, `Telemetry_Macro`, `Telemetry_Audit_Oversight` | Public-source summary scores, macro indicators and oversight source counts. |
| `Telemetry_Time_Series`, `Telemetry_Forecast` | Political-economy observations and forecast/baseline outputs, including their recorded status. |

Model values derived from the survey are withheld when fewer than **five** responses are recorded or their provenance is unavailable. The fixed model rows are cleared if the threshold is no longer met. No individual survey responses, dossier records, AI conversation content, attachment content or raw social posts are sent. Five responses do not guarantee anonymity: access to the spreadsheet, previous versions, repeated releases and auxiliary information can still allow inference. Review sharing permissions and the survey's consent before enabling this sync.

Each row's timestamp is the **sync** time, not necessarily the observation date. Source status, period and lineage are retained where supplied; baseline, seeded and model values are not live measurements. Rows are upserted by indicator/period rather than cleared when a source becomes unavailable. Consult `Telemetry_Pipeline_Health` and timestamps before using old rows. The sheet bridge may partially write if Google fails during a multi-tab update; an unconfirmed run is logged and retried. Header conflicts or formulas in target rows stop the sync rather than overwrite existing data. The existing EPU sheet sync has its own status and retries separately.

### Configure the AI copilot

The copilot's cloud responses require a Gemini API key on the Node.js backend. Copy `.env.example` to `.env`, set `GEMINI_API_KEY` to your key, and start the app with `npm run dev`. Keep `.env` private; it is ignored by Git. The backend also accepts a `GEMINIKEY` environment variable. The VS Code **Run KUVHURA Observatory** launch configuration starts the backend and opens the dashboard at `http://localhost:3000`.

Each cloud query reads `telemetry_cache.json` (or `TELEMETRY_CACHE_PATH`) and sends selected depth records and stochastic stream fields to Gemini as context. Run `python depth_telemetry_pipeline.py` to populate the depth records and associated streams; a cache without those fields provides no such evidence. Missing or invalid cache files cause the cloud query to fail explicitly. The prompt requests citations and distinguishes proxies and stale data, but model responses and citations still require human verification. Dashboard model inputs and the offline fallback are separate from this cache grounding.

Without a key, the dashboard still offers its empirical offline reasoning engine. Cloud AI requires the Node.js backend: GitHub Pages and other static hosts cannot serve the `/api/ai/*` routes. For local use, start the backend and open its port 3000 URL rather than opening `index.html` directly or using a separate static server.

To deploy the GitHub Pages backend and telemetry stream on Render:

1. In Render, create a Blueprint from this repository using [`render.yaml`](./render.yaml), or sync the existing Blueprint after these changes are pushed. This defines both the Node.js API and Python WebSocket services. Set `GEMINI_API_KEY` only if needed by other backend routes; never put the key in the repository.
2. Wait for `/api/health` on the Node.js backend and `/health` on the Python stream service. The stream service collects telemetry directly and does not depend on the Node.js service URL.
3. If Render assigns a different WebSocket URL, open the Pages dashboard with `?ws=wss://YOUR-STREAM-SERVICE.onrender.com/`. The page and health endpoint respond without waiting for public feeds; live trends appear when the backend snapshot arrives.

The browser configuration contains only the public backend URL. The Gemini key remains on the backend and is never sent to the browser.

## 5. Stream reported extraction quantities to the map and model

The repository does not currently contain a structured, dated mine-output feed. Its mining map pins are approximate location references, its mining-related social telemetry counts article mentions, and the gold forecast is a market price series; none of those is an extraction quantity. The map therefore starts empty rather than presenting estimates as live production. I checked the [ZIMSTAT mining search](https://zimstat.co.zw/?s=mining) and [MMCZ news](https://www.mmcz.co.zw/news): the public pages provide statistical releases and sector updates, but no machine-readable, mine-level live extraction feed was available. ZIMSTAT's Business Tendency Survey describes quarterly mining capacity-utilization and confidence indicators, not physical quantities. Use ZIMSTAT or Minerals Marketing Corporation publications, or company production reports, only at the cadence and detail actually published by those sources.

To publish a source-attributed report, set `EXTRACTION_INGEST_TOKEN` in the Node.js backend environment and restart the server. A trusted reporter sends each new report to `POST /api/extraction-reports` with an `Authorization: Bearer <token>` header and JSON shaped like:

```json
{
  "id": "source-report-id",
  "siteId": "great-dyke",
  "resource": "gold",
  "quantity": 123.4,
  "unit": "kg",
  "period": "2026-Q3",
  "reportedAt": "2026-10-15T00:00:00Z",
  "source": "Publisher and report title",
  "sourceUrl": "https://publisher.example/report"
}
```

Use only `great-dyke` or `marange` for the currently mapped mining locations; reports for other locations are rejected until the map has a verified location reference. `quantity` and `unit` must reflect the cited source exactly. The API validates the source URL and attribution, then sends accepted reports over `GET /api/extraction-reports/stream` (Server-Sent Events). The map updates its markers and report list, while the Gemini prompt receives the latest reports with an instruction to treat them as unverified reported data. The offline assistant can also display those reports when asked about extraction. No values are synthesized when the feed is empty.

The current Node service keeps extraction reports in memory (up to 500 records), so they are lost when it restarts. The reporter must retain its source data and replay it after restart, or a persistent store should be configured before production use. A live display reflects when a report is ingested; it does not mean the underlying mine output is measured continuously.
