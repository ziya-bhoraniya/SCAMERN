# SCAMERN Python ML & Document Authenticity Service

This standalone FastAPI microservice provides:
- Supervised **scikit-learn** job/internship fraud classification trained on the documented **EMSCAD** dataset.
- Real held-out test metrics (`accuracy`, `precision`, `recall`, `f1_score`, `roc_auc`, and `confusion_matrix`) served from `GET /metrics`.
- Cautious **AI-generated content & document authenticity analysis** (`POST /api/analyze-authenticity` and optional in-memory `POST /api/analyze-document`).

> **Zero Fabricated Results:** No dummy model weights or fake accuracy numbers are bundled. Until you train the model with the real dataset CSV, `/health` reports `"model_status": "untrained"`, `/metrics` and `/api/predict-fraud` return HTTP `503`, and the SCAMERN frontend cleanly falls back to its rule-based engine.

## 1. Local Setup

```bash
cd ml_service
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

## 2. Train the Fraud Detection Model

Download the **EMSCAD** (`fake_job_postings.csv`, ~17,880 rows) dataset from Kaggle:
- University of the Aegean / Kaggle: *"Real / Fake Job Posting Prediction"*

Place it at `ml_service/data/fake_job_postings.csv`, then run:

```bash
python train_model.py --data data/fake_job_postings.csv --out artifacts
```

This generates:
- `artifacts/scamern_fraud_model.joblib` — calibrated TF-IDF + Logistic Regression pipeline and explainable feature weights.
- `artifacts/evaluation_metrics.json` — real held-out 20% stratified test metrics.

## 3. Run the FastAPI Server

```bash
export ALLOWED_ORIGINS="http://localhost:3000"
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

Connect the React frontend by setting `VITE_ML_API_URL=http://localhost:8000` (or your deployed HTTPS URL) in your frontend `.env.local`.

## 4. Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service status & whether a real trained model artifact is loaded |
| `GET` | `/metrics` | Held-out evaluation metrics JSON (`503` if untrained) |
| `POST` | `/api/predict-fraud` | Redacted job/internship fraud probability + top signals (`503` if untrained) |
| `POST` | `/api/analyze-authenticity` | Cautious stylometric, consistency, and PDF metadata analysis |
| `POST` | `/api/analyze-document` | Optional in-memory PDF/DOCX upload analysis (never persists files) |

## 5. Docker Deployment (Cloud Run / Render / Railway)

Ensure `artifacts/` contains your trained model files (or an empty directory if deploying authenticity-only first):

```bash
mkdir -p artifacts
docker build -t scamern-ml-service .
docker run -p 8000:8000 -e ALLOWED_ORIGINS="https://your-frontend-domain.com" scamern-ml-service
```
