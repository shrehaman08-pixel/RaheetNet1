# RahatNet — AI Emergency Relief & Supply Chain Platform

**RahatNet** is an emergency relief logistics and disaster supply chain platform where a swarm of 7 specialized AI agents negotiates every delivery plan in real time, and a deterministic **Safety Guardian** evaluates fixed safety rules to approve, gate for human sign-off, or veto unsafe dispatches.

---

## 1. Problem Statement

During severe disasters such as coastal cyclones, disaster response teams face rapidly changing road floods, vehicle breakdowns, multi-lingual SOS distress messages, and scarce warehouse supplies. Manual coordination risks double-booking stock, routing vehicles into floodwaters or dangerous crosswinds, and delaying urgent aid to vulnerable populations.

RahatNet solves this end-to-end by:
1. Parsing untrusted SOS distress calls in **English, Hindi, or Telugu** into structured relief demands while defending against prompt injection.
2. Monitoring weather and active road hazards alongside real-time warehouse stock and vehicle clearances.
3. Computing a transparent **Fair Priority Score (0–100)** with full per-factor breakdown (`severity`, `people affected`, `vulnerable groups`, `waiting time`).
4. Negotiating delivery routes and vehicles across specialized agents, with a deterministic **Safety Guardian** enforcing hard rules in code (never delegated to an LLM).
5. Enforcing **autonomy with limits**: low-risk orders auto-dispatch immediately; high-risk orders pause for signed-in human coordinator approval; impossible routes escalate explicitly as **No Safe Route** without leaking reserved inventory.

---

## 2. Architecture Diagram

```mermaid
flowchart TD
    UI["Accessible React UI (Map + Text Table + aria-live Log)"] -->|POST /api/sos| API["Express API + Security Middleware (Zod, Rate Limit, CSP, Auth)"]
    UI -->|POST /api/disrupt & /approve| AUTH["Coordinator Auth Guard (HMAC HttpOnly Session)"]
    AUTH --> COORD

    API --> COORD["7. Coordinator Agent"]
    COORD --> INTAKE["1. Intake Agent (EN/HI/TE + Priority Score)"]
    INTAKE -->|Gemini API Structured JSON / Deterministic Fallback| GEMINI["Google Gemini API"]

    COORD -->|Parallel Execution| WX["2. Weather Sentinel Agent"]
    COORD -->|Parallel Execution| INV["3. Inventory Agent (Atomic Reservation)"]
    COORD -->|Parallel Execution| FLEET["4. Fleet Agent (Location & Clearance)"]

    WX -->|Cached + Retry| G_WX["Google Weather API"]
    COORD --> ROUTE["5. Route Agent"]
    ROUTE -->|Cached + Retry| G_ROUTES["Google Routes API"]

    COORD --> GUARD["6. Safety Guardian (Deterministic Code Rules)"]
    GUARD -->|VETO| COORD
    GUARD -->|APPROVED Low Risk| STORE["Firestore / Atomic MemoryStore"]
    GUARD -->|HIGH RISK Human Gate| STORE
    GUARD -->|No Safe Route| ESC["Escalation & Stock Release"]
```

---

## 3. Agent Roles (Typed Modules in `src/agents/`)

| # | Agent Module | Typed Input / Output | Responsibilities |
|---|---|---|---|
| 1 | `src/agents/intake.ts` | `IntakeAgentInput` → `IntakeAgentOutput` | Detects EN/HI/TE language, quarantines prompt injections, calls Gemini structured output (or deterministic fallback), calculates cargo weight and Fair Priority Score breakdown. |
| 2 | `src/agents/weatherSentinel.ts` | `WeatherSentinelInput` → `WeatherSentinelOutput` | Checks weather conditions across destination and warehouses in parallel via Google Weather API (cached) and merges active hazard zones. |
| 3 | `src/agents/inventory.ts` | `InventoryAgentInput` → `InventoryAgentOutput` | Ranks stocked warehouses by proximity and atomically reserves supplies (`FirestoreStore` transactions or `MemoryStore` async mutex) so concurrent requests never double-book. |
| 4 | `src/agents/fleet.ts` | `FleetAgentInput` → `FleetAgentOutput` | Evaluates vehicle GPS coordinates, payload capacity, flood wading limit (`cm`), wind tolerance (`km/h`), and fuel/range safety margin. |
| 5 | `src/agents/route.ts` | `RouteAgentInput` → `RouteAgentOutput` | Requests candidate corridors from Google Routes API (or Demo corridors), decodes polylines, checks geometric intersections against active hazard polygons/circles. |
| 6 | `src/agents/safetyGuardian.ts` | `SafetyGuardianInput` → `SafetyGuardianOutput` | Deterministic TypeScript rule engine evaluating 8 fixed rules (`RULE_NO_ROUTE`, `RULE_HAZARD_INTERSECTION`, `RULE_FLOOD_CLEARANCE`, `RULE_SEVERE_WIND`, `RULE_VEHICLE_CAPACITY`, `RULE_VEHICLE_FUEL`, `RULE_INVENTORY_RESERVED`, `RULE_HIGH_RISK_HUMAN_GATE`). |
| 7 | `src/agents/coordinator.ts` | `CoordinatorSosInput` / `CoordinatorDisruptInput` → `CoordinatorSosOutput` / `CoordinatorDisruptOutput` | Orchestrates parallel agent runs, iterates multi-round veto/re-plan negotiation, tracks orders, releases stock on veto/escalation, and re-plans live during Disrupt events. |

---

## 4. Google Services Used

| Service | Purpose in RahatNet | Key & Security Boundary |
|---|---|---|
| **Gemini API** | Parses English/Hindi/Telugu SOS text using `responseSchema` structured JSON output and summarizes plain-language negotiation logs. Model configured via `GEMINI_MODEL` env var (`gemini-2.5-flash`). | `GEMINI_API_KEY` stays strictly on the server; untrusted SOS text is wrapped in `<SOS_USER_MESSAGE>` delimiters and validated with Zod. |
| **Maps JavaScript API** | Renders interactive warehouses, fleet vehicles, hazard circles, and delivery route polylines in the UI (paired with an accessible text table equivalent). | `GOOGLE_MAPS_BROWSER_KEY` only exposed via `/api/config` and intended to be restricted by HTTP referrer in Google Cloud Console. |
| **Routes API** | Computes real driving distances, traffic-aware ETAs, alternative routes, and encoded polylines for geometric hazard checking (`src/services/routesApi.ts`). | `GOOGLE_MAPS_SERVER_KEY` stays strictly on the server; responses cached for 3 minutes and invalidated immediately upon disruption. |
| **Weather API** | Fetches live temperature, wind speed, and precipitation conditions per depot/target (`src/services/weatherApi.ts`). | `GOOGLE_MAPS_SERVER_KEY` stays strictly on the server; responses cached for 5 minutes with timeouts and retries. |
| **Firestore** | Stores `requests`, `warehouses`, `reservations`, `vehicles`, `hazards`, `orders`, and `negotiation_logs` (`src/services/firestoreStore.ts`) using `runTransaction` for atomic inventory reservation. | Configured via `USE_FIRESTORE=true` & `FIRESTORE_PROJECT_ID` using Cloud Run Application Default Credentials. |
| **Secret Manager** | Resolves server secrets (`GEMINI_API_KEY`, `GOOGLE_MAPS_SERVER_KEY`, `COORDINATOR_AUTH_SECRET`, `COORDINATOR_PASSCODE`) via `src/services/secrets.ts` and Cloud Run secret mounts (`deploy/cloudrun-service.yaml`). | Never committed to git; accessed at runtime using GCP service account permissions. |
| **Cloud Run** | Containerized deployment target (`Dockerfile` + `deploy/cloudrun-service.yaml`) serving both the Express API and built React UI on port `8080`. | Runs as non-root `node` user in production container. |

---

## 5. Setup & Running Locally

### Prerequisites
- **Node.js >= 20** and **npm**

### A. Demo Mode (Zero API Keys Required)
RahatNet automatically boots into **Cyclone Vayu-26 Demo Mode** (Coastal Andhra Pradesh) whenever external API keys are unset or `DEMO_MODE=true`.

```bash
cp .env.example .env
npm install
npm run build
npm start
```
Then open `http://localhost:8080`.

For hot-reload development (API server on `:8080` + Vite UI on `:5173`):
```bash
npm run dev:server
# In a second terminal:
npm run dev
```

### B. Full Google Cloud Production Mode
1. Copy `.env.example` to `.env` and set `DEMO_MODE=false`.
2. Populate `GEMINI_API_KEY`, `GEMINI_MODEL`, `GOOGLE_MAPS_SERVER_KEY`, `GOOGLE_MAPS_BROWSER_KEY` (HTTP referrer-restricted), `USE_FIRESTORE=true`, `FIRESTORE_PROJECT_ID`, and strong random secrets for `COORDINATOR_AUTH_SECRET` and `COORDINATOR_PASSCODE`.
3. To deploy on **Cloud Run** with **Secret Manager**:
   - Store secrets in Secret Manager (`GEMINI_API_KEY`, `GOOGLE_MAPS_SERVER_KEY`, `COORDINATOR_AUTH_SECRET`, `COORDINATOR_PASSCODE`).
   - Build & push container from `Dockerfile`, update `PROJECT_ID` / `REGION` in `deploy/cloudrun-service.yaml`, and deploy via `gcloud run services replace deploy/cloudrun-service.yaml`.

### C. Vercel Deployment (Frontend + Serverless API)
RahatNet includes `vercel.json` and the serverless Express handler `api/index.ts`:
- `vercel.json` builds the React + Vite frontend (`npm run build:ui` → `dist/ui`) and rewrites `/api/*` requests to `api/index.ts`.
- Import the repository in Vercel or deploy via `vercel --prod` after setting environment variables in Project Settings (leave `DEMO_MODE=true` for zero-key Demo Mode, or configure `GEMINI_API_KEY`, `GOOGLE_MAPS_SERVER_KEY`, `GOOGLE_MAPS_BROWSER_KEY`, `USE_FIRESTORE=true`, `COORDINATOR_AUTH_SECRET`, and `COORDINATOR_PASSCODE` for live persistence across serverless invocations).

---

## 6. Running Tests, Lint & Typecheck

All unit and integration tests run with:
```bash
npm test
```

> Note: On Windows PowerShell environments where `.ps1` script execution is restricted, use `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.

Test coverage includes:
- **Unit tests** (`src/tests/unit/`):
  - `priority.test.ts`: Fair Priority Score weights, deduplication, bounds clamping.
  - `safetyGuardian.test.ts`: All 8 deterministic rules (`VETOED`, `APPROVED`, `ESCALATE_HUMAN`).
  - `inventory.test.ts`: Atomic reservation, release, and concurrent double-booking prevention.
  - `validation.test.ts`: Zod validation schemas and prompt-injection sanitization.
  - `intake.test.ts`: English, Hindi, and Telugu SOS extraction + mocked Gemini structured output.
  - `securityMiddleware.test.ts`: Rate limiting (`429`), 32 KB body size limit (`413`), malformed JSON (`400`), safe errors.
- **Integration tests** (`src/tests/integration/`):
  - `sosToDelivery.test.ts`: End-to-end multilingual SOS → autonomous dispatch / human approval → delivery, plus mocked Gemini/Weather/Routes caching.
  - `vetoAndReplan.test.ts`: Safety Guardian veto → revised plan → live Coordinator Disrupt re-plan.
  - `noSafeRoute.test.ts`: Complete corridor blockage → `ESCALATED_NO_SAFE_ROUTE` with zero leaked inventory reservations.
  - `vercelEntry.test.ts`: Vercel serverless handler (`api/index.ts`) routing `/api/health` and `/api/sos`.

Additional checks:
```bash
npm run typecheck
npm run lint
npm run format:check
npm run build
```

---

## 7. Demo Walkthrough Steps (Cyclone Vayu-26)

1. **Verify Demo Mode Banner**: Top banner confirms seeded Cyclone Vayu-26 data and simulated vehicles.
2. **Watch Veto & Re-Plan (English SOS)**:
   - Click preset **"EN: Kakinada Cyclone (Veto -> Re-plan)"** and submit.
   - Observe the **Negotiation Log**: Round 1 proposes `SH-216 Direct Lowland Road`, **Safety Guardian VETOES** (`RULE_HAZARD_INTERSECTION` due to 54 cm Samalkot flood), and Round 2 re-plans onto `SH-40 Elevated Inland Bypass` (`✓ Auto-Dispatched`).
3. **Test Fair Priority & High-Risk Human Gate (Hindi SOS)**:
   - Click preset **"HI: Machilipatnam (High-Risk Human Gate)"** and submit.
   - Inspect the **4-part Fair Priority Breakdown** (`Severity`, `Affected`, `Vulnerable`, `Waiting`) and notice the order pauses in **`⚠ High Risk — Awaiting Approval`** because of Machilipatnam squall conditions.
   - Sign in using the header **Coordinator Sign-In** (`coordinator` / `rahat-demo-2026` in Demo Mode) and click **Approve High-Risk Dispatch**.
4. **Test Low-Risk Auto-Dispatch (Telugu SOS)**:
   - Click preset **"TE: Srikakulam Relief (Low-Risk Auto-Dispatch)"** and submit — dispatches automatically via clear north corridor.
5. **Trigger Live "Disrupt" & No Safe Route Escalation**:
   - In **Live "Disrupt" Simulation**, select **Flood Road Corridor → `SH-40 Elevated Inland Bypass`** (or **Break Down Vehicle**) and click **Disrupt & Re-Plan Live**.
   - Active Kakinada orders immediately re-negotiate; when all corridors are blocked, RahatNet explicitly logs **`⛔ Escalated — No Safe Route`** and releases reserved stock back to warehouses.

---

## 8. Assumptions & Limits

- **Deterministic Safety Boundary**: LLMs (Gemini) are strictly limited to entity extraction and plain-language summaries; all safety vetoes and autonomy gates execute deterministically in TypeScript (`src/agents/safetyGuardian.ts`).
- **Single-Region Seed Coordinates**: Demo Mode geocoding includes 7 coastal Andhra Pradesh cities/towns and 6 inter-city corridors; production deployments with Google Routes API support arbitrary coordinates across India or any region.
- **In-Memory Demo Store Scope**: `MemoryStore` preserves state per process for local demos and tests; horizontal Cloud Run scaling requires `USE_FIRESTORE=true` so inventory reservations and orders share transactional state across instances.
- **Map Key Restrictions**: `GOOGLE_MAPS_BROWSER_KEY` is intentionally sent to the browser for the Maps JS SDK and must be restricted by HTTP referrer in Google Cloud Console; `GOOGLE_MAPS_SERVER_KEY` and `GEMINI_API_KEY` remain server-only.
