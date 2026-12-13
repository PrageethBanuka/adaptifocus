# 🎯 AdaptiFocus — Adaptive Attention Management

A Chrome extension that helps students stay focused during online study sessions using context-aware classification (domain lists plus page-title keyword rules) and graduated micro-interventions.

> **Research Project** — Built as part of an academic study on adaptive attention management for digital wellbeing.

## ✨ Key Features

- **Context-Aware Classification** — Unlike simple domain blockers, AdaptiFocus analyses page titles (not page content) to distinguish between educational YouTube lectures and distraction videos
- **Multi-Agent System** — Context Agent, Pattern Agent, and Intervention Agent work together for intelligent decision-making
- **Graduated Interventions** — Gentle nudges → stronger reminders → focus prompts, adapting to your behavior
- **Real-Time Analytics** — Track focus time, distraction patterns, and study session progress
- **Consent-Based Collection** — After sign-in and consent, sends domain, page address without URL parameters, page title, and visit timing; never page text, form inputs, keystrokes, or search queries. Users can delete their data from the extension. See the [privacy policy](extension-legacy/privacy_policy.html).

## 🏗️ Architecture

```
┌──────────────────┐     ┌──────────────────────────────────┐
│  Chrome Extension │ ←→  │     FastAPI Backend               │
│  (Manifest V3)   │     │  ┌──────────┐ ┌───────────────┐  │
│  • Tab Tracking   │     │  │ Context  │ │ Pattern       │  │
│  • Popup UI       │     │  │ Agent    │ │ Classifier    │  │
│  • Interventions  │     │  │ (rules)  │ │ (experimental │  │
│  • Google Auth    │     │  └──────────┘ │  baseline)    │  │
└──────────────────┘     │               └───────────────┘  │
                          │  ┌──────────┐ ┌───────────────┐  │
┌──────────────────┐     │  │Interven- │ │ Analytics     │  │
│  React Dashboard  │ ←→  │  │tion Agent│ │ Engine        │  │
│  (Vite + Charts)  │     │  └──────────┘ └───────────────┘  │
└──────────────────┘     └──────────────────────────────────┘
```

## 📁 Project Structure

```
research_project/
├── backend/               # FastAPI server
│   ├── agents/           # Multi-agent system (Context, Pattern, Intervention)
│   ├── api/              # REST API routes (auth, events, analytics)
│   ├── database/         # SQLAlchemy models (PostgreSQL/SQLite)
│   ├── ml/               # ML pipeline (Random Forest, feature extraction)
│   └── tests/            # pytest test suite (28 tests)
├── extension/            # AdaptiFocus 3.0: local-first extension (TypeScript, WXT)
│   ├── src/core/         # Pure decision logic (classifier cascade, nudge ladder)
│   ├── src/storage/      # IndexedDB visit store
│   └── src/entrypoints/  # Service worker (and, next, popup, overlay, insights)
├── extension-legacy/     # Frozen 2.1.0 server-based extension (Manifest V3, vanilla JS)
├── dashboard/            # React + Vite analytics dashboard
│   └── src/components/   # Charts, timeline, focus metrics
├── paper/                # LaTeX research paper
└── docs/                 # Guides & documentation
```

## 🚀 Quick Start

### Backend
```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

### Extension
1. Go to `chrome://extensions/` → Enable Developer Mode
2. Click **Load Unpacked** → Select `extension-legacy/` folder
3. Click the 🎯 icon → **Dev Login** (for local testing)

### Dashboard
```bash
cd dashboard
npm install && npm run dev
```

## 🧠 Context-Aware Classification

AdaptiFocus uses title-based keyword analysis to override domain classification:

| Scenario | Traditional Blocker | AdaptiFocus |
|---|---|---|
| YouTube → MIT Lecture | ❌ Blocked | ✅ Study |
| YouTube → Cat Videos | ❌ Blocked | ❌ Distraction |
| Reddit → Python Tutorial | ❌ Blocked | ✅ Study |
| Reddit → Memes | ❌ Blocked | ❌ Distraction |

## 🧪 Experiment Design

Users are randomly assigned to one of three groups:
- **Adaptive** — Full graduated interventions
- **Static Block** — Simple domain blocking
- **Control** — Tracking only, no interventions

## 🔐 Authentication

- **Production**: Google Sign-In via `chrome.identity`
- **Local Dev**: Dev Login endpoint (`/auth/dev-login`)
- Session management via JWT

## 🛠️ Tech Stack

| Component | Technology |
|---|---|
| Backend | Python, FastAPI, SQLAlchemy |
| ML | scikit-learn (experimental Random Forest baseline) |
| Database | PostgreSQL (prod) / SQLite (dev) |
| Extension | Chrome Manifest V3, vanilla JS |
| Dashboard | React, Vite, Recharts |
| Auth | Google OAuth + JWT |
| Deployment | Render, Docker |

## 📊 ML Status

The session-pattern model (Random Forest) is an experimental baseline trained on rule-derived labels, so its scores do not measure real-world accuracy and no accuracy figure is claimed. Live classification uses domain lists and keyword rules on the server; no third-party AI service is used. The baseline is being replaced by a benchmarked on-device classifier.

## 🤝 Contributing and security

- [Contributing guide](CONTRIBUTING.md): setup per component, commit style, privacy rules
- [Quality checklist](docs/QUALITY_CHECKLIST.md): what every pull request and release passes
- [Security policy](SECURITY.md): report vulnerabilities privately
- [Code of conduct](CODE_OF_CONDUCT.md)

## 📄 License

MIT

## 🧭 Product and architecture plan

- [Notion-ready product and delivery plan](docs/notion_plan.md)
- [Current system, target architecture, and startup strategy](docs/current_system_and_startup_strategy.md)

## 👤 Author

Banuka Rajapaksha
