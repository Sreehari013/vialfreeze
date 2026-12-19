# VialFreeze

**Serverless Vaccine Cold-Chain Thermal Safety & Conditioning Platform for India's Universal Immunization Programme (UIP)**

- **Live App (AWS Amplify):** [https://vialfreeze.amplify.app](https://vialfreeze.amplify.app)
- **Cloud Region & Tier:** AWS Asia Pacific (Sydney) `ap-southeast-2` — ₹0 AWS Free Plan
- **Hackathons:** Winter Hacks 2026 & AWS Winter League 2026

---

## The Problem

Most vaccine cold-chain monitoring focuses on summer heat, yet accidental **winter freeze-kill** is one of the most silent causes of potency loss across India's 29,000+ immunization cold-chain points:

- **VVMs cannot detect freezing:** Vaccine Vial Monitors (VVMs) only track cumulative heat exposure—they never change color when a vaccine freezes.
- **Rushed ice-pack conditioning kills freeze-sensitive vials:** Pulling `-20°C` ice packs straight from a deep freezer and packing them into a 1.7 L vaccine carrier on a cold winter morning (`3°C–8°C`) can drop **Hepatitis B, Pentavalent, and PCV** below their **`-0.5°C`** freeze threshold (and **IPV, DPT, TT** below **`-3.0°C`**) within minutes.
- **Summer heat excursions still matter:** Conversely, packing warm cool-water packs in hot ambient weather (`30°C+`) can push vials above the **`+8.0°C`** upper safety limit.

**VialFreeze** replaces guesswork with a zero-hardware, deterministic physics simulator, a bounded AWS Strands clinical agent, a non-bypassable Python safety guardrail, and an atomic DynamoDB dispatch lock.

---

## System Architecture

<img src="docs/architecture.png" alt="VialFreeze System Architecture" width="100%" />

### How a Request Flows End-to-End
1. **Frontend (AWS Amplify):** React + Vite + Tailwind CSS + Recharts Mission Control UI with an interactive top-down **1.7 L Vaccine Carrier SVG**, live city presets, and one-click counterfactual recalculation.
2. **Serverless Core (AWS Lambda — `vialfreeze-api`, `ap-southeast-2`):**
   - `weather_client.py` fetches live ambient clinic temperatures from **Open-Meteo** (no API key required).
   - `physics.py` runs a 2-stage coupled thermodynamic simulation (conditioning + 360-minute transport) and computes the exact safe conditioning wait time.
   - `agent.py` runs an **AWS Strands Agent** with 3 deterministic `@tool` functions backed by **Amazon Bedrock (Nova Micro)** and an 8-second deterministic fallback so clinical safety never stalls.
   - `safety_hook.py` enforces a **non-bypassable clinical guardrail** in Python—blocking freeze breaches, `> +8.0°C` heat excursions, sub-zero coolant locks, and prohibited salt-water conditioning hacks (`NO_SALT_WATER_OVERRIDE`).
3. **Persistence, Alerts & Voice Guidance:**
   - **Amazon DynamoDB (`VialFreezeSessions`):** Enforces an atomic `ConditionExpression` (`risk_status <> :red AND dispatch_status = :pending`) that physically returns `409 Conflict` on unsafe dispatches and `200 OK` on verified safe carriers.
   - **Amazon SNS (`VialFreezeAlerts`):** Sends automated Primary Health Centre (PHC) email alerts on critical risk states.
   - **Amazon Polly (`Aditi`, `en-IN` / `hi-IN`):** Generates spoken conditioning cues for busy field health workers.

---

## Key Features

- **Dual-Hazard Protection (Freeze & Heat):** Detects both sub-zero freeze-kill (`<= -0.5°C` / `-3.0°C`) and heat excursions (`> +8.0°C`), targeting the WHO `+2.0°C` to `+8.0°C` safe envelope.
- **One-Click Safe Counterfactual:** Shows the unsafe planned curve in red alongside the recommended safe curve in green, letting workers apply the exact calculated conditioning wait time in one click.
- **Interactive 1.7 L Carrier SVG:** Visualizes all 4 temperature-colored cooling packs, the outer freeze-safe buffer ring (`OPV`, `BCG`, `Measles`), and the center protected pouch (`HepB`, `Pentavalent`, `PCV`, `IPV`, `DPT`, `TT`).
- **Auditable Strands Agent + Safety Hook:** Displays every `@tool` call trace and a 3-row clinical guardrail inspector, including a live **"Test Unsafe Salt-Water Hack"** button that proves the guardrail intercepts unsafe shortcuts.
- **Atomic DynamoDB Dispatch Lock:** Prevents unsafe carrier sign-off at the database layer (`409 Conflict`) and maintains a live recent-sessions audit log.

---

## Physics Equations Summary

VialFreeze models carrier thermodynamics in two deterministic stages (`backend/physics.py`):

### Stage A — Bench Conditioning (Newton's Law of Cooling)
Ice packs taken from a deep freezer ($T_{\text{freezer}} = -20.0^\circ\text{C}$ default) warm toward ambient clinic temperature ($T_{\text{amb}}$) over conditioning wait time $t_{\text{wait}}$ (minutes) with rate constant $k_{\text{cond}} = 0.0115\text{ min}^{-1}$:

$$
T_{\text{pack}}(t_{\text{wait}}) = T_{\text{amb}} - (T_{\text{amb}} - T_{\text{freezer}}) \cdot e^{-k_{\text{cond}} \cdot t_{\text{wait}}}
$$

- When $T_{\text{amb}} \le 0.5^\circ\text{C}$ (e.g., sub-zero high-altitude clinics like Leh), bench conditioning cannot thaw frozen packs—VialFreeze automatically mandates **Cool Water Packs (`+4.0°C`)**.

### Stage B — 360-Minute Coupled Transport ODE
Inside the closed 1.7 L vaccine carrier, pack temperature ($T_p$) and center vial temperature ($T_v$) evolve against ambient air ($T_{\text{amb}}$) via coupled Euler integration ($\Delta t = 1\text{ min}$, 360 steps, sampled every 15 minutes):

- **Air-Pack-Wall Coupling:** $\alpha_{\text{in}} = 0.025\text{ min}^{-1}$ (reduced by **35%** to $0.01625\text{ min}^{-1}$ when freeze-safe outer buffer vials `OPV`/`BCG`/`Measles` shield the inner pouch), wall leakage $k_{\text{wall}} = 0.0022\text{ min}^{-1}$, and pack-to-vial transfer $\alpha_{\text{pack-vial}} = 0.012\text{ min}^{-1}$.
- **Phase-Change Latent Buffers:** Models `0°C` ice melting (`LATENT_MELT_BUDGET_C = 18.0°C`) and freezing (`LATENT_FREEZE_BUDGET_C = 22.0°C`) plateaus so packs hold near `0°C` during phase transition.
- **Safety Classification:**
  - `RED`: Vial drops to/below strictest manifest freeze threshold (`-0.5°C` or `-3.0°C`) **or** exceeds `+8.0°C` heat limit.
  - `AMBER`: Vial enters the marginal buffer zone near the freeze/heat boundary.
  - `GREEN`: Vial stays safely within `+2.0°C` to `+8.0°C` for the full 6-hour outreach window.

---

## Backend API Routes

| Method & Route | Purpose |
| :--- | :--- |
| `GET /health` | Liveness check for the Lambda Function URL |
| `POST /analyze` | Fetches live weather, runs physics ODE + Strands Agent + Safety Hook, saves session to DynamoDB, and returns Polly voice cue |
| `POST /dispatch` | Executes atomic DynamoDB conditional lock (`200 OK` if `GREEN`, `409 Conflict` if `RED`) |
| `GET /sessions?limit=10` | Returns recent dispatch audit sessions sorted newest-first |
| `POST /alert` | Triggers a manual Amazon SNS alert for an active high-risk session |

---

## Local Setup & Running Tests

### 1. Backend & Unit Tests (24 Automated Tests)
```powershell
cd D:\Projects\vialfreeze
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt

# Run the full pytest suite (physics, safety hook, Strands agent, SNS/Polly alerts)
pytest -v
```

### 2. Run the Local Development Backend
```powershell
python backend/local_server.py
# Runs on http://localhost:8000 with an in-memory DynamoDB 409/200 lock
```

### 3. Run the React Frontend
```powershell
cd frontend
npm install
npm run dev
# Opens at http://localhost:5173
```

*(Note: For local testing against `local_server.py`, set `VITE_API_URL=http://localhost:8000` in `frontend/.env`. This file is git-ignored so AWS Amplify continues using the live Lambda Function URL in production.)*

---

## AI Tools & Open-Source Credits

In accordance with Winter Hacks 2026 transparency guidelines, the following AI tools, SDKs, APIs, and public references were used in building VialFreeze:

- **AI Coding & Architecture Assistance:** Google Gemini (used for pair-programming, thermodynamic ODE verification, unit test design, UI refinement, and documentation drafting).
- **Agentic & Cloud AI Frameworks:** AWS Strands Agents SDK (`strands-agents`), Amazon Bedrock (`apac.amazon.nova-micro-v1:0`), Amazon Polly (`Aditi` standard voice synthesis).
- **Open-Source Libraries & APIs:**
  - [Open-Meteo](https://open-meteo.com/) — Free live weather and geocoding API.
  - [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), and [Recharts](https://recharts.org/) — Frontend UI and interactive thermal curves.
  - [Boto3](https://boto3.amazonaws.com/v1/documentation/api/latest/index.html) & [Pytest](https://docs.pytest.org/) — AWS SDK and automated backend verification.
- **Domain & Clinical References:**
  - World Health Organization (WHO) — *Immunization in Practice* & *How to Condition Ice-Packs* cold-chain guidelines (`+2°C` to `+8°C` target range, freeze-sensitivity thresholds, and prohibition of salt-water conditioning).
  - Ministry of Health & Family Welfare (MoHFW), Government of India — Universal Immunization Programme (UIP) vaccine carrier packing standards and eVIN cold-chain context.
