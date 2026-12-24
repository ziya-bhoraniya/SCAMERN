# SCAMERN – AI-Powered Job & Internship Fraud Detection Platform

<p align="center">
  <a href="https://scamern-759238882268.asia-southeast1.run.app">
    <strong>🚀 LIVE DEMO — Try SCAMERN</strong>
  </a>
</p>

<p align="center">
  AI-Powered Job & Internship Fraud Detection Platform
</p>

> Evaluate internship offers, job offers, and PDF/DOCX offer letters with server-side **Gemini AI** analysis, transparent rule-based scoring, automatic PII redaction, private per-user Firestore history, and branded PDF report exports.

`React 19` · `TypeScript` · `Vite 8` · `Tailwind CSS v4` · `Express 4` · `Gemini AI (@google/genai)` · `Firebase Auth & Firestore` · `PDF.js` · `Mammoth` · `jsPDF`

SCAMERN is an AI-powered job and internship fraud detection and document authenticity platform built for students, graduates, and job seekers to review offers for common warning signs before responding, sharing personal documents, or sending money.

Users can either **upload a PDF or DOCX offer letter directly** (with zero manual form entry required) or **enter offer details manually** with an optional supporting document. Files are parsed locally in the browser (extracting text and non-sensitive PDF metadata), sensitive contact details are redacted before leaving the device, and the redacted opportunity signals are evaluated by **Gemini AI** (`gemini-helium`) through a server-side Express endpoint (`/api/ai/analyze`) alongside deterministic rule-based checks. Results save automatically to each user's private Firebase Firestore history and export as three-section branded PDF reports.

---

## Table of Contents

1. [Overview](#scamern--ai-powered-job--internship-fraud-detection-platform)
2. [Problem Statement](#problem-statement)
3. [Project Objectives](#project-objectives)
4. [Key Features](#key-features)
5. [Technology Stack](#technology-stack)
6. [Project Architecture](#project-architecture)
7. [Application Workflow](#application-workflow)
8. [Firebase Integration](#firebase-integration)
9. [Installation and Setup Instructions](#installation-and-setup-instructions)
10. [Environment Variables and API Configuration](#environment-variables-and-api-configuration)
11. [Security and Privacy](#security-and-privacy)
12. [Screenshots and Visual Assets](#screenshots-and-visual-assets)
13. [Future Enhancements](#future-enhancements)
14. [Disclaimer](#disclaimer)

---

## Problem Statement

Students and early-career job seekers are frequently targeted by fraudulent job and internship offers delivered through messaging apps, free email accounts, and third-party job boards. Common tactics include:

- Upfront registration, training, onboarding, or refundable security deposit requests.
- Fake equipment or software purchase reimbursements (including cheque/wire-transfer schemes).
- Unstructured, chat-only, or skipped interview processes paired with same-day acceptance pressure.
- Recruiter contact originating from unverified free webmail or encrypted chat apps rather than an official corporate domain.
- Vague, contradictory, or missing offer letter terms (such as no company address, missing compensation details, or unverified signatory information).

Verifying every message manually is slow and error-prone. SCAMERN gives candidates a structured, privacy-preserving workspace to inspect signals consistently before taking action.

---

## Project Objectives

- Provide a fast, accessible way to inspect both **internship** and **full-time job** offers for common risk indicators.
- Support **frictionless direct offer letter upload** (PDF and DOCX) without forcing users to transcribe document details by hand.
- Combine **Gemini AI contextual fraud analysis** with transparent **deterministic rule-based checks** for explainable risk scoring.
- Keep raw uploaded offer letters, email usernames, and phone numbers **out of persistent cloud storage** and redact contacts prior to AI analysis.
- Deliver actionable reports showing *why* specific signals require caution and *what* verification steps to take next.
- Enforce strict per-user account isolation using Firebase Authentication and zero-trust Cloud Firestore security rules.
- Allow users to manage their own saved reports cleanly—view, copy summary, export as PDF, and permanently delete individual records.

---

## Key Features

### Job / Internship Description Analysis
- Separate **Internship Checker** and **Job Offer Checker** workspaces tailored to each opportunity type.
- Manual entry mode (`Enter Details Manually` tab) covering company name, role title, compensation/stipend, work mode, recruiter domain, contact channel, interview process, payment requests, offer urgency, source platform, and offer summary.
- Optional PDF or DOCX attachment inside the manual form to combine document-level findings with manually entered signals in a single unified report.

### Direct Offer Letter Upload and Analysis
- Default `Upload Offer Letter` tab lets users upload a **PDF** or **DOCX** file directly—**no manual fields required**.
- Drag-and-drop and file browser upload with strict validation:
  - Supported formats: `.pdf` (validated via `%PDF-` signature) and `.docx` (validated via ZIP `PK\x03\x04` signature).
  - Limits: maximum **10 MB**, **20 PDF pages**, and **30,000 extracted characters**.
  - Clear inline error feedback for unsupported file types, oversized files, empty/corrupt files, password-protected PDFs, or image-only PDFs without extractable text.
- View uploaded file name and size/page/word metadata, and **Replace** or **Remove** the file at any time.
- Automatically extracts structured details from document text:
  - Company name
  - Candidate name
  - Job role / title
  - Salary / stipend
  - Joining date
  - Recruiter details (**domain only**; email local-parts and phone numbers are redacted)
  - Company address
  - Terms and conditions
- Missing fields in the uploaded document are explicitly surfaced as findings in the generated report rather than forcing manual entry.

### Gemini AI Fraud Detection & Hybrid Scoring (`/api/ai/analyze`)
- Uses the official **`@google/genai`** SDK on the Express backend (`server.ts`) calling **`gemini-helium`** via the stateless Interactions API (`store: false`) with structured JSON schema output.
- Evaluates redacted opportunity details, recruitment patterns, compensation cues, payment requests, urgency language, and extracted offer letter text.
- Produces an AI fraud likelihood score (`0–100%`), classification label, confidence level, concise summary, key warning signs, and recommended verification steps.
- Combines deterministic rule-based checks (`45%`) with Gemini AI fraud likelihood (`55%`) and enforces a high-risk floor (`>= 70%`) when explicit upfront payment requests are selected.
- Gracefully falls back to deterministic rule-based checks and local document authenticity analysis if the AI endpoint is unavailable or times out, clearly indicating **`Gemini AI Unavailable — Rule-Based Active`** in the report.

### Document Authenticity & AI-Generated Content Analysis
- Evaluates uploaded **PDF and DOCX** offer letters via **Gemini AI** (`source: 'gemini_ai'`), with an automatic client-side fallback (`src/lib/authenticityAnalyzer.ts`, `source: 'local_fallback'`).
- Inspects AI-like generic phrasing, sentence patterns, repetitive phrasing, unfilled template placeholders, formatting inconsistencies, company/recruiter consistency, and available **PDF metadata** (`creator`, `producer`, `title`, `subject`, `creationDate`, `modDate`, `pdfVersion`).
- Uses cautious likelihood tiers (**Lower AI Likelihood**, **Mixed / Moderate Signals**, **Elevated AI-Like Patterns**, or **Inconclusive**) with confidence bands (`low`, `moderate`, `high`, `insufficient_data`). Documents under 120 readable words default to **Inconclusive**.
- Never claims conclusive proof of AI authorship from writing style or metadata alone.

### Risk Score and Risk Classification
Every analysis produces a **0–100% estimated risk indicator** mapped to three gapless bands enforced identically in both the application and Firestore security rules:

| Risk Score | Level Label | Internal Code | Meaning |
| :--- | :--- | :--- | :--- |
| `0% – 30%` | **Lower Risk** | `low_concern` | Few or no common risk signals detected; still verify independently. |
| `31% – 60%` | **Needs Caution** | `needs_review` | Mixed or incomplete signals warrant additional checks before proceeding. |
| `61% – 100%` | **High Risk** | `high_caution` | Multiple high-concern indicators present; avoid payments or sensitive data sharing. |

### Suspicious Indicator Detection
Findings are grouped across four structured categories:
- **Company Signals** — missing or unverified company identity, address gaps, or vague opportunity details.
- **Recruiter Channel** — free webmail domains (e.g., Gmail/Yahoo/Outlook), messaging-app-only recruiting (WhatsApp/Telegram), or missing corporate domain.
- **Offer Letter Terms** — urgency/same-day pressure, skipped or chat-only interviews, guaranteed selection claims, missing terms/joining dates, or inconsistencies.
- **Payment & Fees** — registration/training fees, refundable security deposits, equipment/software purchases, cheque/wire transfers, gift cards, or cryptocurrency requests.

### User Authentication
- Protected routes (`internship-checker`, `job-checker`, and `history`) automatically redirect unauthenticated users to the Login screen (`auth`).
- Supports **Firebase Authentication**:
  - **Email and Password** sign-up (`createUserWithEmailAndPassword`) and sign-in (`signInWithEmailAndPassword`).
  - **Google Sign-In** popup (`signInWithPopup` with `prompt: 'select_account'`).
- Anonymous sessions are rejected by Firestore security rules.
- Navigation UI avoids displaying the user's email address on screen.

### Individual User Analysis History
- Every completed **Job**, **Internship**, and **Direct Offer Letter** analysis is saved automatically to the logged-in user's private Firestore subcollection: `users/{uid}/analyses/{analysisId}`.
- Filter saved reports by **All**, **Offer Letters**, **Internships**, and **Job Offers**.
- Loads up to **100 reports** per query (`limit(100)`) and sorts newest first in client memory to avoid composite Firestore index dependencies.
- Open any saved record to inspect its full risk score, AI analysis, document authenticity findings, verification checklist, and disclaimer.

### Report Management
- **Three-Section Risk Report**:
  - **Section A — Fraud Risk Assessment**: Risk indicator (`0–100%`), classification tier, rule-based findings (`pdf-*` and `doc-*` document findings grouped together), and the **Gemini AI Analysis** card.
  - **Section B — Document Authenticity Assessment**: AI-generated content likelihood (allowing **Inconclusive**), confidence level, analysis source (`Gemini AI analysis` or `Local analysis`), AI-like vs. human-written indicators, consistency findings, PDF metadata observations, and supporting evidence (shown on uploaded-document reports).
  - **Section C — Final Assessment & Verification Steps**: Consolidated summary, disclaimer, and **interactive Verification Checklist** with completion counter (merged with AI-suggested steps when available).
- **Copy Summary**: Copies a concise, plain-text risk summary (including Gemini AI analysis and authenticity likelihood when present) to the clipboard.
- **Download PDF**: Dynamically lazy-loads `jspdf` (`src/lib/pdfReportExporter.ts`) to generate clean, multi-page branded A4 vector PDFs on desktop and mobile (`SCAMERN-<company>-<id>.pdf`), including **Section A (Gemini AI Fraud Assessment)**, **Section B (Document Authenticity Assessment)**, and **Section C (Final Assessment & Verification Steps)** while stripping email local-parts and excluding Firebase credentials or user IDs.
- **Individual Report Deletion**: Every report (in History and inside Report View) includes a delete action with an inline confirmation dialog (`Confirm Delete` / `Cancel`). Confirmed deletions permanently remove only that single report from Firestore and update the UI immediately. There is intentionally **no "Delete All" button**.

### Logout Functionality
- Clearly visible **Logout** button in both the desktop top navigation bar (beside Profile) and the mobile navigation menu.
- Calls Firebase `signOut(auth)`, clears active React session and loaded report history from memory, resets pending protected redirects, and returns the user to the Login page.
- Does **not** delete or modify any saved analysis history in Firestore.

---

## Technology Stack

### Active Application Dependencies
| Layer | Technology | Version (from `package.json`) | Purpose |
| :--- | :--- | :--- | :--- |
| UI Framework | React & React DOM | `^19.0.1` | Component-based single-page application |
| Language | TypeScript | `^7.0.2` | Static typing across UI, backend server, extractors, and services |
| Build Tool | Vite | `^8.3.0` | Frontend bundling and dev middleware (port 3000) |
| Backend Server | Express | `^4.21.2` | Serves Vite/static app, `/api/health`, and `/api/ai/analyze` |
| AI Engine | `@google/genai` (`gemini-helium`) | `^2.32.0` | Server-side fraud risk & document authenticity analysis |
| Env Loading | `dotenv` | `^17.2.3` | Loads server-side environment variables |
| Styling | Tailwind CSS (`@tailwindcss/vite`) | `^4.3.3` | Responsive navy-blue and white utility styling |
| Icons | `lucide-react` | `^0.546.0` | Crisp UI iconography |
| Auth & Database | Firebase JS SDK (`firebase/auth`, `firebase/firestore`) | `^13.5.1` | User authentication and per-user Firestore persistence |
| PDF Parsing | `pdfjs-dist` (bundled local worker, lazy-loaded) | `^6.5.438` | Browser-side PDF text and metadata extraction |
| DOCX Parsing | `mammoth` (lazy-loaded) | `^1.13.1` | Browser-side DOCX raw text extraction |
| PDF Export | `jspdf` (lazy-loaded) | `^4.2.1` | Client-side vector A4 PDF report generation |
| Rules Linting | `@firebase/eslint-plugin-security-rules` | `^0.0.2` | Flat ESLint config checks for `firestore.rules` |

> **Bundle Efficiency:** Heavy document libraries (`pdfjs-dist`, `mammoth`, and `jspdf`) are dynamically imported on demand when extracting an uploaded file or exporting a PDF.
>
> **Note on Unused Starter Package:** `package.json` also lists `recharts` from the base project template. It is **not** imported or used by the current SCAMERN source code.

---

## Project Architecture

```text
scamern/
├── index.html                        # App HTML entry point
├── server.ts                         # Express server + Gemini AI proxy routes (/api/health, /api/ai/analyze)
├── package.json                      # Scripts and dependencies
├── vite.config.ts                    # Vite build & dev server configuration
├── tsconfig.json                     # TypeScript compiler configuration
├── eslint.config.js                  # ESLint configuration (including Firestore rules)
├── .env.example                      # Environment variable placeholders (no secrets)
├── firebase-applet-config.json       # Firebase client config (public web SDK identifiers)
├── firebase-blueprint.json           # Canonical Firestore schema definition
├── firestore.rules                   # Zero-trust Firestore security rules
├── security_spec.md                  # Security & privacy design specification
├── metadata.json                     # Application metadata
└── src/
    ├── main.tsx                      # React root mount
    ├── App.tsx                       # App state, route guard, auth listener, logout handler
    ├── index.css                     # Global Tailwind CSS styles
    ├── types.ts                      # Shared TypeScript interfaces and route types
    ├── mammoth.d.ts                  # Minimal TypeScript declaration for mammoth
    ├── assets/
    │   └── images/                   # Local illustration assets
    ├── components/
    │   ├── Navbar.tsx                # Responsive top nav bar with Profile & Logout
    │   ├── Footer.tsx                # Site footer
    │   ├── HomePage.tsx              # Landing page
    │   ├── AboutPage.tsx             # Platform overview & methodology page
    │   ├── AuthPage.tsx              # Email/Password & Google Sign-In/Sign-Up screen
    │   ├── CheckerWorkspace.tsx      # Direct Upload & Manual Entry tabs for both checkers
    │   ├── OfferLetterUpload.tsx     # Drag-and-drop PDF/DOCX uploader with validation
    │   ├── ReportView.tsx            # Three-section report view, PDF download, single delete
    │   ├── AnalysisHistoryPage.tsx   # Per-user history list, filter tabs, download, delete
    │   ├── ErrorBoundary.tsx         # Runtime UI error boundary
    │   └── SafeImage.tsx             # Resilient image wrapper
    └── lib/
        ├── firebase.ts               # Firebase init, Auth/Firestore exports, redacted errors
        ├── analysesService.ts        # Firestore CRUD (create, list, get, delete)
        ├── aiApiClient.ts            # Calls /api/ai/analyze, blends scores, handles fallback
        ├── documentExtractor.ts      # Unified PDF/DOCX validator and text extractor
        ├── pdfExtractor.ts           # PDF.js signature check, metadata, limits, worker extraction
        ├── offerDetailsExtractor.ts  # Structured field parser + email/phone redaction
        ├── pdfAnalyzer.ts            # Document-specific fraud indicator rules
        ├── authenticityAnalyzer.ts   # Local cautious document authenticity fallback engine
        ├── analyzer.ts               # Deterministic rule-based risk engine (manual & direct modes)
        ├── pdfReportExporter.ts      # Client-side branded A4 PDF exporter
        └── assets.ts                 # Centralized paths for active local visual assets
```

### Data Flow Summary

```text
User (Browser)
  │
  ├─► Firebase Auth (Email/Password or Google Sign-In)
  │
  ├─► Checker Workspace
  │     ├── Direct Upload Tab: PDF / DOCX ──► Local Extraction (pdfjs-dist / mammoth)
  │     │                                  ──► Field Parsing, Metadata & PII Redaction
  │     │                                  ──► Rule-Based Engine (analyzer.ts)
  │     │
  │     └── Manual Details Tab: Form Input (+ Optional PDF/DOCX)
  │                                        ──► Rule-Based Engine (analyzer.ts)
  │
  ├─► Server-Side AI Enrichment (POST /api/ai/analyze on server.ts)
  │     ├── Redacted inputs + rule score ──► Gemini AI (@google/genai · gemini-helium)
  │     │                                  ──► Blended Score (45% rules + 55% AI, floor >= 70% on fees)
  │     │                                  ──► Document Authenticity Estimate (when file uploaded)
  │     └── Graceful Fallback (offline/error) ──► Deterministic Rules + Local Authenticity Analyzer
  │
  ├─► AnalysisReport Object (zero raw uploaded files, redacted contacts)
  │     ├── Automatic Save ──► Cloud Firestore (/users/{uid}/analyses/{id})
  │     ├── Display        ──► ReportView.tsx (Sections A, B, and C)
  │     └── Export         ──► jsPDF Local Download (SCAMERN-<company>-<id>.pdf)
  │
  └─► History Page ──► Filter (All / Offer Letters / Internships / Job Offers)
                   ──► Re-open Report / Download PDF / Individual Delete
```

---

## Application Workflow

### Workflow A: Direct Offer Letter Analysis (Default)
1. **Login** with Email/Password or Google Sign-In.
2. Open **Internship Checker** or **Job Offer Checker** (defaults to the **Upload Offer Letter** tab).
3. Drag and drop or browse for a `.pdf` or `.docx` offer letter (up to 10 MB).
4. Click **Analyse Offer Letter** — SCAMERN extracts text and metadata locally (`Reading Document...`), parses key offer fields, redacts email usernames and phone numbers, runs rule-based checks, sends redacted signals to **`/api/ai/analyze`** (Gemini AI), and computes a blended `0–100%` risk indicator (falling back to rule-based + local authenticity analysis if Gemini AI is unavailable).
5. View the full three-section report immediately: **Fraud Risk Assessment**, **Document Authenticity Assessment**, and **Final Assessment & Verification Steps**.
6. The report is **automatically saved** to your private Firestore history (with an on-screen confirmation banner).
7. Optionally **Copy Summary**, **Download PDF**, or later delete the report individually from History or the Report View.

### Workflow B: Manual Description Analysis
1. **Login** and open **Internship Checker** or **Job Offer Checker**.
2. Switch to the **Enter Details Manually** tab.
3. Fill in the opportunity details (and optionally attach a PDF/DOCX offer letter for combined analysis).
4. Click **Analyze Opportunity** to generate the unified report, save it automatically to History, and optionally copy the summary or download it as a PDF.

### Workflow C: History, Export, Deletion, and Logout
- Navigate to **History** to filter saved analyses (`All`, `Offer Letters`, `Internships`, `Job Offers`), reopen full reports, or download PDFs.
- Click the delete (trash) icon on any single report and confirm via the inline confirmation prompt to delete it permanently.
- Click **Logout** in the top navigation bar (or mobile menu) to sign out, clear in-memory session state, and return to the Login page.

---

## Firebase Integration

SCAMERN uses **Firebase Authentication** and **Cloud Firestore** only. **Firebase Storage is not used**, because uploaded offer letters are processed exclusively in browser memory and never uploaded to cloud file storage.

### Firestore Collection Structure
All saved reports live under a strict per-user subcollection:

```text
/users/{userId}/analyses/{analysisId}
```

### Stored Document Fields (`firebase-blueprint.json` & `firestore.rules`)
Each document strictly requires the original 21 fields and optionally allows **2 strictly validated extension maps** (keeping historical reports backward-compatible):

- **Identifiers & Timestamp**: `id` (`SC-<base36>-<hex>`), `ownerId` (Firebase UID), `createdAt` (server timestamp via `serverTimestamp()`, validated against `request.time`).
- **Opportunity Metadata**: `kind` (`'internship' | 'job'`), `companyName`, `roleTitle`, `compensation`, `workMode`, `recruiterDomain` (domain-only, no `@` or spaces), `contactChannel`, `interviewProcess`, `paymentMentioned`, `offerUrgency`, `sourcePlatform`, `offerSummary` (max 4,000 chars; stores redacted structured summary on direct uploads).
- **Assessment Payload**: `riskPercentage` (`0–100`), `overallLevel` (`'low_concern' | 'needs_review' | 'high_caution'`), `overallSummary` (max 2,000 chars), `findings` (1–10 structured objects), `verificationChecklist` (1–10 strings), `disclaimer`.
- **Optional `aiAssessment`**: `status` (`'available' | 'unavailable'`), `model`, `fraudLikelihoodScore` (`0–100 | null`), `ruleBasedScore`, `combinedScore`, `predictionLabel`, `summary`, `keyWarningSigns` (max 6), `verificationSteps` (max 6), `confidence` (`'low' | 'moderate' | 'high' | 'insufficient_data'`), `note`.
- **Optional `authenticityAssessment`**: `likelihoodLevel` (`'lower' | 'mixed' | 'elevated' | 'inconclusive'`), `confidence` (`'low' | 'moderate' | 'high' | 'insufficient_data'`), `wordCount`, `summary`, `aiIndicators`, `humanIndicators`, `metadataObservations`, `consistencyFindings`, `supportingEvidence` (each max 6), `disclaimer`, `source` (`'gemini_ai' | 'local_fallback'`).

### Security Rules Enforcement (`firestore.rules`)
- **Global Default Deny**: `match /{document=**} { allow read, write: if false; }`.
- **No Anonymous Access**: `isSignedIn()` rejects anonymous auth providers.
- **Owner-Only Operations**:
  - `get`, `list`, and `delete` require `request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid`.
  - `create` validates exact field keys, types, lengths, enum values, `@`-free `recruiterDomain`, gapless risk-score band matching, finding structure, optional `aiAssessment` and `authenticityAssessment` schemas, and `createdAt == request.time`.
  - `update` is **disabled (`allow update: if false`)** — reports are immutable once created.

---

## Installation and Setup Instructions

### Prerequisites
- **Node.js** (v22+ recommended) and **npm**
- A **Gemini API key** (configured server-side as `GEMINI_API_KEY`)
- A **Firebase project** with:
  - **Authentication** enabled (`Email/Password` and optionally `Google` sign-in providers).
  - **Cloud Firestore** database provisioned.

### Local Setup

1. **Clone the repository and install dependencies:**
   ```bash
   git clone <repository-url>
   cd scamern
   npm install
   ```

2. **Configure server-side environment variables:**
   Copy `.env.example` to `.env` (never commit `.env`) and set your `GEMINI_API_KEY`.

3. **Configure Firebase client settings:**
   Ensure `firebase-applet-config.json` is present in the project root with your own Firebase web app identifiers (public client configuration only—never commit private service account keys):
   ```json
   {
     "apiKey": "<YOUR_FIREBASE_WEB_API_KEY>",
     "authDomain": "<YOUR_PROJECT>.firebaseapp.com",
     "projectId": "<YOUR_PROJECT_ID>",
     "storageBucket": "<YOUR_PROJECT>.firebasestorage.app",
     "messagingSenderId": "<YOUR_SENDER_ID>",
     "appId": "<YOUR_APP_ID>",
     "firestoreDatabaseId": "<YOUR_FIRESTORE_DATABASE_ID>"
   }
   ```

4. **Deploy Firestore security rules** (using Firebase CLI or your hosting environment):
   ```bash
   firebase deploy --only firestore:rules
   ```

5. **Start the full-stack development server** (runs Express + Vite middleware on port `3000`):
   ```bash
   npm run dev
   ```

### Available npm Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts Express server with Vite middleware on `http://localhost:3000` (`tsx server.ts`) |
| `npm run build` | Builds the production React bundle into `dist/` |
| `npm run start` | Runs the production server serving `dist/` and `/api/*` routes (`node server.ts`) |
| `npm run preview` | Serves the static Vite production build locally (without Express API routes) |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run clean` | Removes build output artifacts |
| `npx eslint firestore.rules` | Validates `firestore.rules` syntax and security rules checks |

---

## Environment Variables and API Configuration

The template `.env.example` file defines two placeholder variables:

```env
# GEMINI_API_KEY: Server-side API key used by server.ts (/api/ai/analyze).
GEMINI_API_KEY="MY_GEMINI_API_KEY"

# APP_URL: Hosting URL placeholder for self-referential links.
APP_URL="MY_APP_URL"
```

| Configuration Item | Source File | Currently Used? | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server env / `.env` | Yes (server-side only) | Authenticates `@google/genai` calls in `server.ts` (`/api/ai/analyze`) |
| `APP_URL` | Server env / `.env` | Optional | Hosting URL metadata placeholder |
| Firebase Web Config | `firebase-applet-config.json` | Yes | Initializes Firebase Auth & named Firestore database (`src/lib/firebase.ts`) |

### Important Configuration Notes
- **Server-Side Gemini API Architecture**: Browser requests call SCAMERN's own Express proxy endpoint (`POST /api/ai/analyze`), keeping `GEMINI_API_KEY` exclusively on the server and supporting graceful fallback whenever the key or endpoint is unavailable.
- **Health Endpoint**: `GET /api/health` returns JSON indicating the active AI engine (`gemini`), configured status (boolean only), and model name (`gemini-helium`).
- **Firebase Web Config**: SCAMERN initializes Firebase from `firebase-applet-config.json` (`src/lib/firebase.ts`), passing the configured `firestoreDatabaseId` explicitly. Firebase web client config identifies your project to the browser and relies on **Firebase Authentication** and **Firestore Security Rules** to protect user data.
- **Never commit secrets**: Do not place `.env` files, API keys, service account JSON files, private keys, database passwords, OAuth client secrets, or personal credentials in the repository or `README.md`.

---

## Security and Privacy

SCAMERN is designed with strict privacy and least-privilege defaults:

- **Local Document Processing**: Uploaded PDF and DOCX offer letters are read strictly inside the user's browser using `pdfjs-dist` (with a locally bundled worker—no external CDN worker fetch) and `mammoth`. Raw file binaries are never sent to a server or stored in Firebase.
- **Automatic Contact Redaction**: Extracted recruiter contact details store the **domain only** (never full email addresses). Phone numbers and email local-parts inside extracted offer text are redacted both before sending text to `/api/ai/analyze` and prior to saving in Firestore.
- **Stateless AI Calls**: Gemini Interactions API requests set `store: false` so submitted opportunity text is not persisted by the AI endpoint as conversation state.
- **Zero-Trust Firestore Rules**: Global default-deny rules, strict schema validation, owner-only reads/creates/deletes, immutable records (`allow update: if false`), and no anonymous access.
- **Redacted Error Logging**: `src/lib/firebase.ts` replaces user IDs in error paths with `users/[redacted]` and logs only safe error codes and operation metadata—never emails, tokens, or raw document payloads.
- **Clean PDF Exports**: Generated PDF reports (`src/lib/pdfReportExporter.ts`) exclude user emails, Firebase UIDs, project IDs, and internal configuration values.
- **Privacy-Aware Navigation**: The top navigation bar does not display the logged-in user's email address.

---

## Screenshots and Visual Assets

### Live UI Screenshots (To Be Added)
Captured screenshots of the running application are not yet committed to this repository. When adding screenshots (for example, inside a `docs/screenshots/` folder), recommended captures include:
- Landing Page (`Home`)
- Login / Sign-Up Screen (`Auth`)
- Direct Offer Letter Upload Workspace (`PDF / DOCX`)
- Three-Section Generated Risk Report View (Gemini AI Analysis & Document Authenticity)
- Saved Analysis History with Filter Tabs & Delete Confirmation
- Sample Exported PDF Report

### Included Illustration Assets
The repository includes light navy-blue and white visual assets referenced by `src/lib/assets.ts` and displayed across the UI:

| Asset | Purpose | Path |
| :--- | :--- | :--- |
| Hero Shield | Landing page hero visual | `src/assets/images/hero_3d_shield_light_1798013516420.jpg` |
| Internship Card | Internship Checker card visual | `src/assets/images/card_3d_internship_light_1798013513458.jpg` |
| Job Offer Card | Job Offer Checker card visual | `src/assets/images/card_3d_job_offer_light_1798013514952.jpg` |
| Security Visual | About page visual | `src/assets/images/about_3d_security_light_1798013516833.jpg` |

---

## Future Enhancements

The following capabilities are **planned ideas for future versions** and are **not currently implemented**:

- **OCR for Scanned PDFs**: Extracting text from image-based or photographed offer letters that lack embedded text layers.
- **Live Domain & Company Checks**: Server-side WHOIS/DNS age lookups and official corporate registry checks for recruiter domains.
- **Password Reset Flow**: Self-service email password reset inside the authentication screen.
- **Multi-Language Support**: Extending pattern detection and extracted-field parsing beyond English offer letters.
- **Live Application Screenshots**: Adding captured desktop and mobile screenshots to the documentation.

---

## Disclaimer

SCAMERN provides **estimated risk indicators** based on submitted text, extracted document fields, deterministic pattern rules, and AI-assisted evaluation. Authorship likelihood assessments are cautious estimates and cannot conclusively determine whether a document was written by a human or generated by AI. Results are intended strictly for informational and awareness purposes—they do **not** constitute legal advice, background checks, definitive proof of fraud, or verification of an employer's legitimacy. Always verify job and internship offers independently through official company websites, verified corporate email channels, and trusted professional networks before sharing sensitive personal documents or sending money.

## 📸 Project Screenshots

### Homepage
![SCAMERN Homepage](./Homepage.png)

### Dashboard
![SCAMERN Dashboard](./Dashboard.png)

### Internship Analysis
![Internship Analysis](./Internship%20-%20Analysis.png)

### Weblook
![Weblook](./Weblook.png)
