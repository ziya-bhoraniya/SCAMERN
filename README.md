# SCAMERN – AI-Powered Job & Internship Fraud Detection Platform

> Evaluate internship offers, job offers, and PDF/DOCX offer letters locally in the browser with transparent risk scoring, automatic PII redaction, private per-user Firestore history, and branded PDF report exports.

`React 19` · `TypeScript` · `Vite 8` · `Tailwind CSS v4` · `Firebase Auth & Firestore` · `PDF.js` · `Mammoth` · `jsPDF`

SCAMERN is a client-side web application built for students, graduates, and job seekers who want a structured way to review internship and job offers for common warning signs before responding, sharing personal documents, or sending money.

Users can either **upload a PDF or DOCX offer letter directly** (with zero manual form entry required) or **enter offer details manually** with an optional supporting document. Files are parsed locally in the browser, scored into a transparent risk indicator (`0–100%`), saved automatically to each user's private Firebase Firestore history, exported as branded PDF reports, and deleted individually on demand.

> **Transparency Note on Analysis Engine:** Although SCAMERN is framed as an AI-assisted fraud detection platform, the **current implementation runs deterministic, rule-based heuristic and pattern analysis entirely inside the browser** (`src/lib/analyzer.ts`, `src/lib/pdfAnalyzer.ts`, and `src/lib/offerDetailsExtractor.ts`). No external LLM API (such as Gemini) or custom backend server is called at runtime.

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
- Keep raw uploaded offer letters, email usernames, and phone numbers **out of persistent cloud storage**.
- Deliver transparent, actionable reports showing *why* specific signals require caution and *what* verification steps to take next.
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

### AI-Based Fraud Detection (Client-Side Heuristic Engine)
- Evaluates offers deterministically in the browser using curated pattern rules and weighted risk scoring—no external AI API calls are made in the current version.
- Cross-checks form fields (when provided) alongside extracted offer-letter text to produce consolidated findings and a tailored verification checklist.
- Returns clear, plain-language observations and recommended next steps for every flagged item.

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
- Open any saved record to inspect its full risk score, findings, verification checklist, and disclaimer.

### Report Management
- **View Full Report**: Displays the structured summary card, risk score indicator and tier badge, extracted offer details (for direct uploads), separate form-based and offer-letter findings, and an **interactive Verification Checklist** with live completion progress.
- **Copy Summary**: Copies a concise, plain-text risk summary (including report ID, opportunity metadata, risk indicator, extracted details, signals, and disclaimer) to the clipboard.
- **Download PDF**: Dynamically lazy-loads `jspdf` (`src/lib/pdfReportExporter.ts`) to generate clean, branded A4 vector PDFs on desktop and mobile. Supports single- or multi-page output saved as `SCAMERN-<company>-<id>.pdf`. Includes SCAMERN branding, company name, job role, risk score, risk level, suspicious indicators, verification findings, final assessment, and analysis date while normalizing Unicode symbols, stripping email local-parts, and excluding Firebase credentials or user IDs. Available both on every completed report and via a quick download button on every saved History item.
- **Individual Report Deletion**: Every report (in History and inside Report View) includes a delete action with an inline confirmation dialog (`Confirm Delete` / `Cancel`). Confirmed deletions permanently remove only that single report from Firestore and update the UI immediately with a confirmation notice. There is intentionally **no "Delete All" button**.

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
| Language | TypeScript | `^7.0.2` | Static typing across UI, extractors, and services |
| Build Tool | Vite | `^8.3.0` | Dev server (port 3000) and production bundling |
| Styling | Tailwind CSS (`@tailwindcss/vite`) | `^4.3.3` | Responsive navy-blue and white utility styling |
| Icons | `lucide-react` | `^0.546.0` | Crisp UI iconography |
| Auth & Database | Firebase JS SDK (`firebase/auth`, `firebase/firestore`) | `^13.5.1` | User authentication and per-user Firestore persistence |
| PDF Parsing | `pdfjs-dist` (bundled local worker, lazy-loaded) | `^6.5.438` | Browser-side PDF text extraction |
| DOCX Parsing | `mammoth` (lazy-loaded) | `^1.13.1` | Browser-side DOCX raw text extraction |
| PDF Export | `jspdf` (lazy-loaded) | `^4.2.1` | Client-side vector A4 PDF report generation |
| Rules Linting | `@firebase/eslint-plugin-security-rules` | `^0.0.2` | Flat ESLint config checks for `firestore.rules` |

> **Bundle Efficiency:** Heavy document libraries (`pdfjs-dist`, `mammoth`, and `jspdf`) are dynamically imported on demand when extracting an uploaded file or exporting a PDF.
>
> **Note on Unused Starter Packages:** `package.json` also lists `@google/genai`, `express`, `dotenv`, and `recharts` from the base project template. These packages are **not** imported or executed by the current SCAMERN source code.

---

## Project Architecture

```text
scamern/
├── index.html                        # App HTML entry point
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
    │   ├── ReportView.tsx            # Risk report display, PDF download, single delete
    │   ├── AnalysisHistoryPage.tsx   # Per-user history list, filter tabs, download, delete
    │   ├── ErrorBoundary.tsx         # Runtime UI error boundary
    │   └── SafeImage.tsx             # Resilient image wrapper
    └── lib/
        ├── firebase.ts               # Firebase init, Auth/Firestore exports, redacted errors
        ├── analysesService.ts        # Firestore CRUD (create, list, get, delete)
        ├── documentExtractor.ts      # Unified PDF/DOCX validator and text extractor
        ├── pdfExtractor.ts           # PDF.js signature check, limits, worker extraction
        ├── offerDetailsExtractor.ts  # Structured field parser + email/phone redaction
        ├── pdfAnalyzer.ts            # Document-specific fraud indicator rules
        ├── analyzer.ts               # Heuristic risk engine (manual & direct modes)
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
  │     │                                  ──► Field Parsing & PII Redaction
  │     │                                  ──► Heuristic Analysis (analyzer.ts)
  │     │
  │     └── Manual Details Tab: Form Input (+ Optional PDF/DOCX)
  │                                        ──► Heuristic Analysis (analyzer.ts)
  │
  ├─► AnalysisReport Object (zero raw uploaded files, redacted contacts)
  │     ├── Automatic Save ──► Cloud Firestore (/users/{uid}/analyses/{id})
  │     ├── Display        ──► ReportView.tsx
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
4. Click **Analyse Offer Letter** — SCAMERN extracts text locally (`Reading Document...`), parses key offer fields, redacts email usernames and phone numbers, flags missing details and warning signs, and calculates a `0–100%` risk score.
5. View the full risk report immediately, including extracted fields, categorized findings, and the interactive verification checklist.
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
Each document strictly requires (and allows *only*) these 21 fields:

- **Identifiers & Timestamp**: `id` (`SC-<base36>-<hex>`), `ownerId` (Firebase UID), `createdAt` (server timestamp via `serverTimestamp()`, validated against `request.time`).
- **Opportunity Metadata**: `kind` (`'internship' | 'job'`), `companyName`, `roleTitle`, `compensation`, `workMode`, `recruiterDomain` (domain-only, no `@` or spaces), `contactChannel`, `interviewProcess`, `paymentMentioned`, `offerUrgency`, `sourcePlatform`, `offerSummary` (max 4,000 chars; stores redacted structured summary on direct uploads).
- **Assessment Payload**: `riskPercentage` (`0–100`), `overallLevel` (`'low_concern' | 'needs_review' | 'high_caution'`), `overallSummary` (max 2,000 chars), `findings` (1–10 structured objects with `id`, `category`, `title`, `level`, `observation`, `recommendedAction`), `verificationChecklist` (1–10 strings), `disclaimer`.

### Security Rules Enforcement (`firestore.rules`)
- **Global Default Deny**: `match /{document=**} { allow read, write: if false; }`.
- **No Anonymous Access**: `isSignedIn()` rejects anonymous auth providers.
- **Owner-Only Operations**:
  - `get`, `list`, and `delete` require `request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid`.
  - `create` validates exact field keys, types, lengths, enum values, `@`-free `recruiterDomain`, gapless risk-score band matching, finding structure, and `createdAt == request.time`.
  - `update` is **disabled (`allow update: if false`)** — reports are immutable once created.

---

## Installation and Setup Instructions

### Prerequisites
- **Node.js** (LTS recommended) and **npm**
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

2. **Configure Firebase client settings:**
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

3. **Deploy Firestore security rules** (using Firebase CLI or your hosting environment):
   ```bash
   firebase deploy --only firestore:rules
   ```

4. **Start the development server** (runs on port `3000`):
   ```bash
   npm run dev
   ```

### Available npm Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts Vite dev server on `http://localhost:3000` |
| `npm run build` | Builds the production bundle into `dist/` |
| `npm run preview` | Serves the production build locally for preview |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run clean` | Removes build output artifacts |
| `npx eslint firestore.rules` | Validates `firestore.rules` syntax and security rules checks |

---

## Environment Variables and API Configuration

The template `.env.example` file defines two placeholder variables:

```env
# GEMINI_API_KEY: Template placeholder for Gemini AI API calls.
# Not used by the current client-side heuristic analyzer.
GEMINI_API_KEY="MY_GEMINI_API_KEY"

# APP_URL: Hosting URL placeholder for self-referential links.
APP_URL="MY_APP_URL"
```

| Configuration Item | Source File | Currently Used? | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | `.env.example` | No | Template placeholder; no LLM API calls are made today |
| `APP_URL` | `.env.example` | No (hosting metadata) | Template placeholder for deployed app URL |
| Firebase Web Config | `firebase-applet-config.json` | Yes | Initializes Firebase Auth & named Firestore database (`src/lib/firebase.ts`) |

### Important Configuration Notes
- **No LLM API Key Required Today**: Because the active risk analyzer runs locally in the browser using heuristic rules, **no Gemini API key is needed** to run SCAMERN's current features.
- **Firebase Web Config**: SCAMERN initializes Firebase from `firebase-applet-config.json` (`src/lib/firebase.ts`), passing the configured `firestoreDatabaseId` explicitly. Firebase web client config identifies your project to the browser and relies on **Firebase Authentication** and **Firestore Security Rules** (never obscurity) to protect user data.
- **Never commit secrets**: Do not place service account JSON files, private keys, database passwords, OAuth client secrets, or personal credentials in the repository or `README.md`.

---

## Security and Privacy

SCAMERN is designed with strict privacy and least-privilege defaults:

- **Local Document Processing**: Uploaded PDF and DOCX offer letters are read strictly inside the user's browser using `pdfjs-dist` (with a locally bundled worker—no external CDN worker fetch) and `mammoth`. Raw file binaries are never sent to a server or stored in Firebase.
- **Automatic Contact Redaction**: Extracted recruiter contact details store the **domain only** (never full email addresses). Phone numbers and email local-parts inside extracted offer text are redacted prior to saving.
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
- Generated Risk Report View & Risk Score Indicator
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

- **Optional Server-Side AI Analysis**: Integrating a backend proxy endpoint for context-aware LLM review alongside the deterministic heuristic rules.
- **OCR for Scanned PDFs**: Extracting text from image-based or photographed offer letters that lack embedded text layers.
- **Live Domain & Company Checks**: Server-side WHOIS/DNS age lookups and official corporate registry checks for recruiter domains.
- **Password Reset Flow**: Self-service email password reset inside the authentication screen.
- **Multi-Language Support**: Extending pattern detection and extracted-field parsing beyond English offer letters.
- **Live Application Screenshots**: Adding captured desktop and mobile screenshots to the documentation.

---

## Disclaimer

SCAMERN provides **estimated risk indicators** based on submitted text, extracted document fields, and common pattern rules. Results are intended strictly for informational and awareness purposes—they do **not** constitute legal advice, background checks, definitive proof of fraud, or verification of an employer's legitimacy. Always verify job and internship offers independently through official company websites, verified corporate email channels, and trusted professional networks before sharing sensitive personal documents or sending money.
