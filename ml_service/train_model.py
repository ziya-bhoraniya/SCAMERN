"""Train and evaluate the SCAMERN job & internship fraud classification pipeline.

Dataset expected:
    EMSCAD (Employment Scam Aegean Dataset / Kaggle "Real / Fake Job Posting Prediction")
    https://www.kaggle.com/datasets/shivamb/real-or-fake-fake-jobposting-prediction

This script intentionally refuses to fabricate training data or evaluation metrics.
If the real CSV dataset is missing, it exits with an actionable error message.

Usage:
    python train_model.py --data data/fake_job_postings.csv --out artifacts
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.compose import ColumnTransformer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

MODEL_VERSION = "scamern-tfidf-logreg-v1.0"
DATASET_NAME = "EMSCAD (Employment Scam Aegean Dataset)"

PAYMENT_PATTERN = re.compile(
    r"\b(registration\s+fee|training\s+fee|security\s+deposit|refundable|wire\s+transfer|"
    r"gift\s+card|crypto|bitcoin|pay\s+to\s+apply|upfront\s+payment|processing\s+fee|"
    r"equipment\s+purchase|cashier'?s?\s+check|check\s+deposit)\b",
    re.IGNORECASE,
)

URGENCY_PATTERN = re.compile(
    r"\b(urgent|immediately|today|tonight|24\s+hours|act\s+now|limited\s+seats|"
    r"guaranteed\s+income|no\s+experience\s+needed|instant\s+hire|hiring\s+immediately)\b",
    re.IGNORECASE,
)

FREE_EMAIL_PATTERN = re.compile(
    r"\b(gmail\.com|yahoo\.com|outlook\.com|hotmail\.com|proton\.me|protonmail\.com|"
    r"icloud\.com|whatsapp|telegram)\b",
    re.IGNORECASE,
)

REQUIRED_COLUMNS = {"description", "fraudulent"}


def _clean_text(series: pd.Series) -> pd.Series:
    return series.fillna("").astype(str).str.strip()


def build_feature_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Transform raw EMSCAD-style or SCAMERN request rows into model features."""
    def col(name: str, default: Any = "") -> pd.Series:
        if name in df.columns:
            return df[name]
        return pd.Series([default] * len(df), index=df.index)

    title = _clean_text(col("title"))
    company_profile = _clean_text(col("company_profile"))
    description = _clean_text(col("description"))
    requirements = _clean_text(col("requirements"))
    benefits = _clean_text(col("benefits"))
    salary_range = _clean_text(col("salary_range"))

    combined_text = (
        title + " " + company_profile + " " + description + " " + requirements + " " + benefits
    ).str.replace(r"\s+", " ", regex=True).str.strip()

    def to_binary(series: pd.Series) -> pd.Series:
        return pd.to_numeric(series, errors="coerce").fillna(0).clip(0, 1).astype(float)

    features = pd.DataFrame(index=df.index)
    features["combined_text"] = combined_text
    features["employment_type"] = _clean_text(col("employment_type")).replace("", "Unknown")
    features["required_experience"] = _clean_text(col("required_experience")).replace("", "Unknown")
    features["required_education"] = _clean_text(col("required_education")).replace("", "Unknown")
    features["industry"] = _clean_text(col("industry")).replace("", "Unknown")
    features["function"] = _clean_text(col("function")).replace("", "Unknown")

    features["telecommuting"] = to_binary(col("telecommuting", 0))
    features["has_company_logo"] = to_binary(col("has_company_logo", 0))
    features["has_questions"] = to_binary(col("has_questions", 0))
    features["missing_company_profile"] = (company_profile.str.len() == 0).astype(float)
    features["missing_requirements"] = (requirements.str.len() == 0).astype(float)
    features["missing_salary"] = (salary_range.str.len() == 0).astype(float)
    features["description_length"] = np.log1p(description.str.len().astype(float))
    features["company_profile_length"] = np.log1p(company_profile.str.len().astype(float))
    features["payment_signal"] = combined_text.str.contains(PAYMENT_PATTERN).astype(float)
    features["urgency_signal"] = combined_text.str.contains(URGENCY_PATTERN).astype(float)
    features["external_channel_signal"] = combined_text.str.contains(FREE_EMAIL_PATTERN).astype(float)
    return features


def build_preprocessor() -> ColumnTransformer:
    text_col = "combined_text"
    cat_cols = [
        "employment_type",
        "required_experience",
        "required_education",
        "industry",
        "function",
    ]
    num_cols = [
        "telecommuting",
        "has_company_logo",
        "has_questions",
        "missing_company_profile",
        "missing_requirements",
        "missing_salary",
        "description_length",
        "company_profile_length",
        "payment_signal",
        "urgency_signal",
        "external_channel_signal",
    ]

    return ColumnTransformer(
        transformers=[
            (
                "text",
                TfidfVectorizer(
                    ngram_range=(1, 2),
                    max_features=20000,
                    min_df=2,
                    sublinear_tf=True,
                    strip_accents="unicode",
                ),
                text_col,
            ),
            ("cat", OneHotEncoder(handle_unknown="ignore", min_frequency=5), cat_cols),
            ("num", StandardScaler(), num_cols),
        ],
        remainder="drop",
    )


def extract_top_feature_weights(
    preprocessor: ColumnTransformer,
    classifier: LogisticRegression,
    top_n: int = 120,
) -> dict[str, list[dict[str, Any]]]:
    """Store strongest linear feature weights for transparent runtime explanations."""
    feature_names = preprocessor.get_feature_names_out()
    coefs = classifier.coef_[0]
    order_pos = np.argsort(coefs)[::-1][:top_n]
    order_neg = np.argsort(coefs)[:top_n]

    return {
        "fraud_increasing": [
            {"feature": str(feature_names[i]), "weight": round(float(coefs[i]), 4)}
            for i in order_pos
            if coefs[i] > 0
        ],
        "legit_leaning": [
            {"feature": str(feature_names[i]), "weight": round(float(coefs[i]), 4)}
            for i in order_neg
            if coefs[i] < 0
        ],
    }


def train(data_path: Path, out_dir: Path) -> None:
    if not data_path.exists():
        raise FileNotFoundError(
            f"Dataset not found at '{data_path}'. Download EMSCAD (fake_job_postings.csv) "
            "from Kaggle (University of the Aegean dataset) and pass --data <path>. "
            "Training aborted—no synthetic or fabricated metrics were generated."
        )

    df = pd.read_csv(data_path)
    missing = REQUIRED_COLUMNS - set(df.columns)
    if missing:
        raise ValueError(f"Dataset is missing required column(s): {sorted(missing)}")

    df = df.dropna(subset=["fraudulent"]).copy()
    y = pd.to_numeric(df["fraudulent"], errors="coerce").fillna(0).astype(int)
    if set(y.unique()) - {0, 1} or y.nunique() < 2:
        raise ValueError("Target column 'fraudulent' must contain both binary classes (0 and 1).")

    X = build_feature_frame(df)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )

    # Fit an uncalibrated pipeline for transparent feature attribution.
    explain_pipeline = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            (
                "classifier",
                LogisticRegression(
                    class_weight="balanced",
                    max_iter=1000,
                    solver="liblinear",
                    random_state=42,
                ),
            ),
        ]
    )
    explain_pipeline.fit(X_train, y_train)

    # Fit a calibrated pipeline for probability estimates.
    calibrated_model = CalibratedClassifierCV(
        estimator=Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                (
                    "classifier",
                    LogisticRegression(
                        class_weight="balanced",
                        max_iter=1000,
                        solver="liblinear",
                        random_state=42,
                    ),
                ),
            ]
        ),
        method="sigmoid",
        cv=3,
    )
    calibrated_model.fit(X_train, y_train)

    y_pred = calibrated_model.predict(X_test)
    y_prob = calibrated_model.predict_proba(X_test)[:, 1]
    tn, fp, fn, tp = confusion_matrix(y_test, y_pred, labels=[0, 1]).ravel()

    metrics: dict[str, Any] = {
        "model_version": MODEL_VERSION,
        "dataset_name": DATASET_NAME,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "total_rows": int(len(df)),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "fraud_rows": int(y.sum()),
        "legitimate_rows": int((y == 0).sum()),
        "fraud_ratio": round(float(y.mean()), 4),
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, y_prob)), 4),
        "confusion_matrix": {
            "true_negative": int(tn),
            "false_positive": int(fp),
            "false_negative": int(fn),
            "true_positive": int(tp),
        },
        "threshold": 0.5,
        "notes": "Computed strictly on held-out 20% stratified test split.",
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    bundle = {
        "model_version": MODEL_VERSION,
        "dataset_name": DATASET_NAME,
        "trained_at": metrics["trained_at"],
        "calibrated_model": calibrated_model,
        "explain_pipeline": explain_pipeline,
        "top_weights": extract_top_feature_weights(
            explain_pipeline.named_steps["preprocessor"],
            explain_pipeline.named_steps["classifier"],
        ),
    }

    model_path = out_dir / "scamern_fraud_model.joblib"
    metrics_path = out_dir / "evaluation_metrics.json"
    joblib.dump(bundle, model_path)
    metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print(f"Saved trained model bundle to: {model_path}")
    print(f"Saved evaluation metrics to:   {metrics_path}")
    print(json.dumps(metrics, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description="Train SCAMERN ML fraud detection model.")
    parser.add_argument(
        "--data",
        type=Path,
        default=Path("data/fake_job_postings.csv"),
        help="Path to EMSCAD fake_job_postings.csv dataset.",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("artifacts"),
        help="Output directory for model bundle and evaluation_metrics.json.",
    )
    args = parser.parse_args()
    train(args.data, args.out)


if __name__ == "__main__":
    main()
