# SahamYar Project History

## 2026-11-15 - Initial product planning
Initial discussions included portfolio and transaction-management ideas.
These were later superseded by the narrower product scope.

## 2026-11-17 - Confirmed product scope
SahamYar was defined as an intelligent Iranian capital-market analysis assistant.
Personal portfolio management, transaction entry, personal profit/loss,
Excel transaction imports and automatic trading were excluded.

Instrument categories were clarified:
- COMMON_STOCK
- RIGHTS
- FUND
- DEBT
- OTHER

A sample alert scenario was documented:
Foolad (فولاد), trigger when price rises above 13,000 Rial.
This is a test example, not a live quote or recommendation.

## 2026-11-17 to 2026-11-20 - Backend review
TSETMC search and instrument classification were reviewed.
Codal financial report parsing and normalization were examined.
Five financial statement types were identified:
income_statement, comprehensive_income, balance_sheet,
equity_changes and cash_flow.

Parser behavior was tested against a real Foolad report sample.
That single sample does not prove compatibility with every Codal layout.

## 2026-11-20 - Price and scheduler hardening
A price-cache and scheduler hardening patch was applied locally.
A previous test run reported 249 passing backend tests.
That result was a historical snapshot and was later superseded by the
469-test verification recorded below.

## 2026-11-21 - Audit and handoff
The project audit identified further review priorities:
Codal retry behavior, response-size limits, date validation,
API error sanitization, technical-indicator data sufficiency,
and scheduler shared-state design.

## 2026-11-22 to 2026-11-27 - Backend and Android integration foundation
The project gained additional backend and Android implementation work,
including market-calendar/status capabilities, instrument-scoped market
status, expanded API coverage, and Android application/build configuration.
The root README and engineering guidance were brought into the main branch.
See the source tree and tests for the exact implemented behavior; this history
entry does not imply that every planned analysis layer is complete.

## 2026-11-28 - Main branch synchronization and verification
The local Termux main branch was fast-forwarded to the GitHub main baseline:
37bcf9df04ce9b2a8a8b417cd60fe677218e43f3.

Verified results on that snapshot:
- Backend: 469 tests passed in 3.27 seconds.
- Android: ./gradlew testDebugUnitTest --rerun-tasks completed successfully;
  Gradle reported 26 actionable tasks executed. The captured summary did not
  include a test-case count.
- Android: ./gradlew testDebugUnitTest assembleDebug completed successfully
  and assembled the debug APK. The unit-test task was up-to-date in that run;
  the forced test rerun is recorded separately above.
- GitHub Actions run #38 on main completed successfully for Backend Tests and
  Android Debug Build.

The Android SDK manager emitted repository-manifest download warnings during
local Gradle execution; they did not prevent the reported successful tasks.

At the last local status check, two untracked files were preserved and were
not part of the tracked main snapshot: app.py and
settings.gradle.kts.before-aliyun.

## 2026-11-28 - Web client, AI technical widget, and Codal HTML statement parser (`web/`)

Added a standalone Node/Express + React RTL web frontend and backend port under
`web/` aligned with SahamYar data contracts and engineering boundaries:

- Connected the web UI directly to `/api/v1/*` endpoints (`stocks/search`,
  `info`, `price`, `history`, `analysis`, `ai-technical-report`,
  `codal`, `financial-reports/:tracing_no`, `market/status`,
  `stocks/:ins_code/market-status`, and `market/overview`).
- Ported Tehran market calendar (`web/server/marketCalendar.ts`), TSETMC client
  (`web/server/tsetmc.ts`), bounded LRU price cache (`web/server/priceService.ts`),
  technical indicators (`web/server/indicators.ts`), and Codal client & 5-statement
  HTML parser (`web/server/codal.ts`, `web/server/codalParser.ts`) to TypeScript,
  aligned with `includeChildren=false` (`Childs=false`).
- Added server-side Gemini short-term technical analysis report generation
  (`web/server/aiAnalysis.ts`, `AiTechnicalWidget`) keeping source facts,
  technical calculations, and AI commentary separated.
- Added interactive 5-statement Codal HTML viewer inside `StockDetailPanel`
  (`GET /api/v1/stocks/:ins_code/financial-reports/:tracing_no`).

Items that remain incomplete and must not yet be treated as complete:
- Automated Codal ingestion/persistence across symbols in the backend.
- Finalized fundamental analysis ratios engine and multi-period fundamental scoring.
- News and announcement impact analysis and global/macro/geopolitical layers.
- Persistent multi-user watchlist/alert delivery backend.
- End-to-end live Codal connectivity verification from restricted cloud egress environments.

## Persistent engineering principles
- Preserve local changes and untracked files.
- Never commit, push or merge without explicit approval.
- Never use destructive Git commands without explicit approval.
- Missing data is not zero.
- Separate source facts, calculations and AI interpretation.
- Make unsupported capabilities explicit.
- Verify current source and tests before claiming implementation status.
- Keep documentation synchronized with the code and clearly date verification.

## 2026-12-14 to 2026-12-15 - Market regime, AI provider audit and Termux synchronization review

### Six-axis Iranian market regime
- Reviewed the six independent axes:
  stock_regime, geopolitical, market_operations, macro_economy,
  liquidity_flow and sectors_parallel.
- Reviewed the regime, history, backtest and AI-summary API routes
  and their frontend integration.
- Confirmed that the main regime dashboard receives its data through
  the parent view; the dashboard itself is not the data-fetching layer.
- Identified remaining UI work: independently expose FX, commodities
  and macro-inflation data statuses, and clearly mark stale data after
  refresh failures.
- Runtime samples showed partial data availability. These samples do
  not establish complete source coverage or statistical validity.

### AI services and provider
- Reviewed aiAnalysis.ts, announcementAnalysis.ts, aiProvider.ts
  and the related server routes and frontend callers.
- Confirmed Gemini as the primary provider and OpenRouter as the
  configured fallback. No automatic billing or provider upgrade was
  authorized.
- Added dependency injection for isolated provider testing.
- Added tests/aiProvider.test.ts and ran:
  npx tsx --test tests/aiProvider.test.ts
  Result: 8 tests passed, 0 failed. Tests used mocks and did not
  consume real API credits.
- Covered provider selection, fallback, missing keys, JSON validation,
  HTTP errors, timeout/abort behavior and secret-safe error logging.
- A live Gemini diagnostic returned HTTP 403. Its exact cause was not
  established; this result does not prove that the API key or model
  identifier is invalid.
- TypeScript checking could not be completed in the Termux environment
  because the platform-specific TypeScript package was unavailable.
  This is an environment limitation, not a confirmed source-code error.

### Incomplete integration identified
- SmartPredictView requests the timing-prediction endpoint, but no
  matching backend route was found during the audit.
- This frontend/backend path is not verified end-to-end and must not
  be described as a completed integration.
- AI route existence and successful mocked provider tests do not
  establish successful live provider access.

### Repository and documentation review
- Local repository: ~/SahamYar/merge-candidate
- Local branch at review: feature/sahamyar-core
- Local HEAD at review: ad56583
- GitHub main baseline: 1263a6d
- The local baseline tree matched origin/main before the current
  uncommitted local work.
- The old feature branch upstream was no longer present after fetch.
- Local modifications, untracked files and backup files were preserved.
- No application deployment, commit or push was performed as part
  of this review.
- Documentation updates are being handled separately and their
  original versions are preserved in documentation-backup-2026-12-15.
