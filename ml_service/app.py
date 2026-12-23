"""FastAPI microservice for SCAMERN ML fraud detection & document authenticity analysis."""

from __future__ import annotations

import io
import json
import os
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from authenticity import analyze_document_authenticity, redact_text
from train_model import build_feature_frame

MODEL_DIR = Path(os.getenv("MODEL_DIR", "artifacts"))
MODEL_PATH = MODEL_DIR / "scamern_fraud_model.joblib"
METRICS_PATH = MODEL_DIR / "evaluation_metrics.json"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
ALLOWED_ORIGINS = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app = FastAPI(
    title="SCAMERN ML Fraud & Authenticity API",
    version="1.0.0",
    description="Supervised scikit-learn job fraud classifier and cautious document authenticity service.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)

MODEL_BUNDLE: dict[str, Any] | None = None
EVAL_METRICS: dict[str, Any] | None = None


def _load_artifacts() -> None:
    global MODEL_BUNDLE, EVAL_METRICS
    if MODEL_PATH.exists():
        MODEL_BUNDLE = joblib.load(MODEL_PATH)
    if METRICS_PATH.exists():
        EVAL_METRICS = json.loads(METRICS_PATH.read_text(encoding="utf-8"))


_load_artifacts()


class FraudPredictionRequest(BaseModel):
    kind: str = Field(default="job", max_length=20)
    title: str = Field(default="", max_length=300)
    company_name: str = Field(default="", max_length=300)
    company_profile: str = Field(default="", max_length=2000)
    description: str = Field(default="", max_length=30000)
    requirements: str = Field(default="", max_length=5000)
    benefits: str = Field(default="", max_length=3000)
    salary_range: str = Field(default="", max_length=200)
    employment_type: str = Field(default="", max_length=100)
    required_experience: str = Field(default="", max_length=100)
    required_education: str = Field(default="", max_length=100)
    industry: str = Field(default="", max_length=100)
    function: str = Field(default="", max_length=100)
    telecommuting: bool = False
    has_company_logo: bool = False
    has_questions: bool = False


class AuthenticityRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=35000)
    file_type: str = Field(default="pdf", max_length=10)
    metadata: dict[str, Any] = Field(default_factory=dict)
    company_name: str | None = Field(default=None, max_length=200)
    recruiter_domain: str | None = Field(default=None, max_length=200)


def _explain_instance(bundle: dict[str, Any], features_df: pd.DataFrame, max_items: int = 5) -> list[str]:
    """Compute top contributing linear features for a single prediction."""
    try:
        pipeline = bundle["explain_pipeline"]
        preprocessor = pipeline.named_steps["preprocessor"]
        classifier = pipeline.named_steps["classifier"]
        transformed = preprocessor.transform(features_df)
        names = preprocessor.get_feature_names_out()
        coefs = classifier.coef_[0]

        row_dense = transformed.toarray()[0] if hasattr(transformed, "toarray") else np.asarray(transformed)[0]
        contributions = row_dense * coefs
        positive_idx = np.argsort(contributions)[::-1]

        signals: list[str] = []
        for idx in positive_idx:
            if contributions[idx] <= 0.05:
                break
            label = str(names[idx])
            clean_label = (
                label.replace("text__", "Keyword/phrase: ")
                .replace("num__", "Signal: ")
                .replace("cat__", "Attribute: ")
                .replace("_", " ")
            )
            signals.append(clean_label[:140])
            if len(signals) >= max_items:
                break
        return signals
    except Exception:
        return []


@app.get("/health")
def health() -> dict[str, Any]:
    trained = MODEL_BUNDLE is not None
    return {
        "status": "ok",
        "model_status": "trained" if trained else "untrained",
        "model_version": MODEL_BUNDLE["model_version"] if trained else None,
        "dataset_name": MODEL_BUNDLE["dataset_name"] if trained else None,
    }


@app.get("/metrics")
def metrics() -> dict[str, Any]:
    if EVAL_METRICS is None:
        raise HTTPException(
            status_code=503,
            detail="No trained model evaluation metrics found. Run train_model.py with the EMSCAD dataset first.",
        )
    return EVAL_METRICS


@app.post("/api/predict-fraud")
def predict_fraud(payload: FraudPredictionRequest) -> dict[str, Any]:
    if MODEL_BUNDLE is None:
        raise HTTPException(
            status_code=503,
            detail="ML model artifact is not trained yet. Run train_model.py with EMSCAD data; falling back to rule-based analysis.",
        )

    safe_desc = redact_text(payload.description)
    safe_profile = redact_text(payload.company_profile)
    row = pd.DataFrame(
        [
            {
                "title": payload.title,
                "company_profile": safe_profile or payload.company_name,
                "description": safe_desc,
                "requirements": redact_text(payload.requirements),
                "benefits": redact_text(payload.benefits),
                "salary_range": payload.salary_range,
                "employment_type": payload.employment_type or ("Internship" if payload.kind == "internship" else "Full-time"),
                "required_experience": payload.required_experience,
                "required_education": payload.required_education,
                "industry": payload.industry,
                "function": payload.function,
                "telecommuting": int(payload.telecommuting),
                "has_company_logo": int(payload.has_company_logo),
                "has_questions": int(payload.has_questions),
            }
        ]
    )

    features = build_feature_frame(row)
    prob = float(MODEL_BUNDLE["calibrated_model"].predict_proba(features)[0, 1])
    pct = round(max(0.0, min(100.0, prob * 100.0)), 1)

    if pct >= 61:
        label = "High Risk"
        confidence = "moderate" if pct >= 75 else "low"
    elif pct >= 31:
        label = "Needs Caution"
        confidence = "low"
    else:
        label = "Lower Risk"
        confidence = "moderate" if pct <= 15 else "low"

    return {
        "model_status": "trained",
        "fraud_probability": pct,
        "prediction_label": label,
        "confidence_band": confidence,
        "model_version": MODEL_BUNDLE["model_version"],
        "dataset_name": MODEL_BUNDLE["dataset_name"],
        "top_signals": _explain_instance(MODEL_BUNDLE, features),
        "metrics_summary": (
            {
                "accuracy": EVAL_METRICS.get("accuracy"),
                "precision": EVAL_METRICS.get("precision"),
                "recall": EVAL_METRICS.get("recall"),
                "f1_score": EVAL_METRICS.get("f1_score"),
            }
            if EVAL_METRICS
            else None
        ),
    }


@app.post("/api/analyze-authenticity")
def analyze_authenticity(payload: AuthenticityRequest) -> dict[str, Any]:
    return analyze_document_authenticity(
        text=payload.text,
        file_type=payload.file_type,
        metadata=payload.metadata,
        company_name=payload.company_name,
        recruiter_domain=payload.recruiter_domain,
    )


@app.post("/api/analyze-document")
async def analyze_document_upload(file: UploadFile = File(...)) -> dict[str, Any]:
    """Optional in-memory PDF/DOCX extraction + authenticity check (never stores files)."""
    filename = (file.filename or "").lower()
    if not (filename.endswith(".pdf") or filename.endswith(".docx")):
        raise HTTPException(status_code=400, detail="Only .pdf and .docx files are supported.")

    raw = await file.read()
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 10 MB limit.")

    metadata: dict[str, Any] = {}
    extracted_text = ""

    if filename.endswith(".pdf"):
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(raw))
        if reader.is_encrypted:
            raise HTTPException(status_code=400, detail="Password-protected PDFs cannot be analyzed.")
        if reader.metadata:
            metadata = {
                "creator": str(reader.metadata.get("/Creator") or ""),
                "producer": str(reader.metadata.get("/Producer") or ""),
                "author": str(reader.metadata.get("/Author") or ""),
                "creationDate": str(reader.metadata.get("/CreationDate") or ""),
                "modDate": str(reader.metadata.get("/ModDate") or ""),
            }
        pages = reader.pages[:20]
        extracted_text = "\n\n".join((p.extract_text() or "").strip() for p in pages).strip()
        file_type = "pdf"
    else:
        from docx import Document

        doc = Document(io.BytesIO(raw))
        extracted_text = "\n".join(p.text.strip() for p in doc.paragraphs if p.text.strip())
        file_type = "docx"

    if len(extracted_text) < 15:
        raise HTTPException(status_code=422, detail="No readable text found in document.")

    return analyze_document_authenticity(
        text=extracted_text[:30000],
        file_type=file_type,
        metadata=metadata,
    )
