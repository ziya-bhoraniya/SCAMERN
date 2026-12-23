"""Cautious AI-generated content & document authenticity analyzer.

Important:
    Stylometric cues and PDF metadata cannot conclusively prove whether a document
    was written by an AI model or a human. This module returns probabilistic
    likelihood tiers and explicitly outputs "inconclusive" when text is short
    or signals conflict.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any

MIN_WORDS_FOR_STYLE_ANALYSIS = 120

GENERIC_AI_PHRASES = [
    "we are pleased to extend",
    "we are thrilled to welcome",
    "delighted to extend",
    "dynamic and fast-paced",
    "leverage your skills",
    "foster a culture",
    "make a meaningful impact",
    "look forward to your contributions",
    "pivotal role",
    "tapestry of",
    "seamless transition",
    "exciting opportunity to grow",
    "esteemed organization",
    "valued member of our team",
    " embark on this journey",
    "aligns seamlessly",
]

TEMPLATE_PLACEHOLDERS = [
    r"\[insert [^\]]+\]",
    r"\[company name\]",
    r"\[candidate name\]",
    r"\[date\]",
    r"\[salary\]",
    r"<insert [^>]+>",
    r"\bTBD\b",
    r"\bXXXX+\b",
]

FREE_EMAIL_DOMAINS = (
    "gmail.com",
    "yahoo.com",
    "outlook.com",
    "hotmail.com",
    "proton.me",
    "protonmail.com",
    "icloud.com",
)

EMAIL_REGEX = re.compile(r"\b([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b")
PHONE_REGEX = re.compile(r"(?:\+?\d[\d\s().-]{7,}\d)")


def redact_text(raw: str) -> str:
    cleaned = EMAIL_REGEX.sub(r"[redacted]@\2", raw)
    return PHONE_REGEX.sub("[phone redacted]", cleaned)


def _split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n{2,}", text.strip())
    return [p.strip() for p in parts if len(re.findall(r"[A-Za-z0-9]+", p)) >= 3]


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-zA-Z']+", text.lower())


def analyze_document_authenticity(
    text: str,
    file_type: str = "pdf",
    metadata: dict[str, Any] | None = None,
    company_name: str | None = None,
    recruiter_domain: str | None = None,
) -> dict[str, Any]:
    safe_text = redact_text(text or "")
    lower = safe_text.lower()
    words = _tokenize(safe_text)
    word_count = len(words)
    sentences = _split_sentences(safe_text)
    metadata = metadata or {}

    ai_indicators: list[str] = []
    human_indicators: list[str] = []
    metadata_observations: list[str] = []
    consistency_findings: list[str] = []
    supporting_evidence: list[str] = []

    ai_score = 0
    human_score = 0

    # 1. Generic / AI-style phrasing frequency
    matched_phrases = [p.strip() for p in GENERIC_AI_PHRASES if p.strip() in lower]
    if len(matched_phrases) >= 3:
        ai_score += 26
        ai_indicators.append(
            f"Multiple polished/generic phrases commonly seen in LLM-drafted letters ({len(matched_phrases)} matches)."
        )
        supporting_evidence.append(f"Matched phrases: {', '.join(matched_phrases[:5])}.")
    elif len(matched_phrases) >= 1:
        ai_score += 10
        ai_indicators.append(
            f"Contains standard boilerplate phrase(s) ({len(matched_phrases)} match(es)), also common in HR templates."
        )
        supporting_evidence.append(f"Matched phrase(s): {', '.join(matched_phrases[:3])}.")
    elif word_count >= MIN_WORDS_FOR_STYLE_ANALYSIS:
        human_score += 12
        human_indicators.append("Low reliance on overly generic LLM-style stock phrasing.")

    # 2. Sentence-length variance (burstiness)
    sentence_lengths = [len(_tokenize(s)) for s in sentences]
    burstiness = None
    if len(sentence_lengths) >= 4:
        mean_len = sum(sentence_lengths) / len(sentence_lengths)
        variance = sum((n - mean_len) ** 2 for n in sentence_lengths) / len(sentence_lengths)
        std_len = math.sqrt(variance)
        burstiness = round(std_len / mean_len, 2) if mean_len > 0 else 0.0
        if burstiness < 0.34:
            ai_score += 20
            ai_indicators.append(
                "Uniform sentence lengths (low structural burstiness) typical of generated or heavily templated prose."
            )
            supporting_evidence.append(
                f"Sentence-length variation ratio: {burstiness} (average {mean_len:.1f} words/sentence)."
            )
        elif burstiness > 0.58:
            human_score += 18
            human_indicators.append(
                "Natural variation in sentence length and pacing typical of human-edited correspondence."
            )
            supporting_evidence.append(
                f"Sentence-length variation ratio: {burstiness} across {len(sentences)} sentences."
            )

    # 3. Repetitive sentence starters & lexical diversity
    if word_count >= 50:
        unique_ratio = round(len(set(words)) / word_count, 2)
        starters = Counter(
            " ".join(_tokenize(s)[:2]) for s in sentences if len(_tokenize(s)) >= 2
        )
        repeated_starters = [
            (starter, count) for starter, count in starters.items() if count >= 3
        ]
        if repeated_starters:
            ai_score += 14
            ai_indicators.append("Repetitive sentence opening patterns detected across paragraphs.")
            sample = ", ".join(f'"{k}" ({v}x)' for k, v in repeated_starters[:3])
            supporting_evidence.append(f"Repeated sentence starters: {sample}.")

        if unique_ratio < 0.42 and word_count >= MIN_WORDS_FOR_STYLE_ANALYSIS:
            ai_score += 10
            ai_indicators.append("Lower lexical diversity suggesting repetitive template or generated phrasing.")
            supporting_evidence.append(f"Unique-word ratio: {unique_ratio}.")
        elif unique_ratio > 0.56 and word_count >= MIN_WORDS_FOR_STYLE_ANALYSIS:
            human_score += 12
            human_indicators.append("Higher lexical variety consistent with role-specific manual drafting.")
            supporting_evidence.append(f"Unique-word ratio: {unique_ratio}.")

    # 4. Template placeholder artifacts & formatting anomalies
    placeholder_hits: list[str] = []
    for pattern in TEMPLATE_PLACEHOLDERS:
        for match in re.findall(pattern, safe_text, flags=re.IGNORECASE):
            placeholder_hits.append(match)
    if placeholder_hits:
        ai_score += 18
        consistency_findings.append(
            "Unfilled template placeholder(s) found inside the offer letter."
        )
        supporting_evidence.append(
            f"Placeholder artifact(s): {', '.join(list(dict.fromkeys(placeholder_hits))[:4])}."
        )

    if re.search(r"(!{2,}|[A-Z]{5,}\s+[A-Z]{5,}\s+[A-Z]{5,})", safe_text):
        consistency_findings.append(
            "Unusual capitalization or repeated exclamation marks deviate from standard HR formatting."
        )

    # 5. Company & recruiter domain consistency
    domains_found = sorted({match.group(2).lower() for match in EMAIL_REGEX.finditer(safe_text)})
    if recruiter_domain and domains_found:
        norm_recruiter = recruiter_domain.lower().strip()
        if any(d != norm_recruiter and d not in FREE_EMAIL_DOMAINS for d in domains_found):
            consistency_findings.append(
                "Multiple distinct corporate email domains appear inside the document—verify official sender."
            )
            supporting_evidence.append(f"Observed email domains: {', '.join(domains_found[:4])}.")
    if any(d in FREE_EMAIL_DOMAINS for d in domains_found):
        consistency_findings.append(
            "Document references a free webmail domain rather than a verified corporate domain."
        )
    if company_name and company_name.lower() not in {"unspecified organization", "unknown company"}:
        occurrences = len(re.findall(re.escape(company_name), safe_text, flags=re.IGNORECASE))
        if occurrences == 0:
            consistency_findings.append(
                "Entered company name does not appear verbatim in the uploaded document text."
            )
        elif occurrences >= 2:
            human_score += 6
            human_indicators.append("Company name appears consistently multiple times across the document.")

    # 6. Specific operational/human anchors (dates, office address, signatory cues)
    if re.search(r"\b(signatory|authorized\s+signature|human\s+resources\s+manager|employee\s+handbook|reporting\s+manager)\b", lower):
        human_score += 8
        human_indicators.append("Includes standard internal HR/onboarding references.")
    if re.search(r"\b(suite|floor|avenue|street|road|park|building|sector|pin|zip)\b", lower):
        human_score += 6
        human_indicators.append("Includes concrete office location or address cues.")

    # 7. PDF metadata inspection (when available)
    if file_type.lower() == "pdf":
        creator = str(metadata.get("creator") or "").strip()
        producer = str(metadata.get("producer") or "").strip()
        author = str(metadata.get("author") or "").strip()
        creation_date = str(metadata.get("creationDate") or "").strip()
        mod_date = str(metadata.get("modDate") or "").strip()

        if not any([creator, producer, author, creation_date, mod_date]):
            metadata_observations.append(
                "PDF metadata fields are empty or stripped (common in re-exported or privacy-scrubbed files)."
            )
        else:
            if creator:
                metadata_observations.append(f"Creator tool reported: {creator[:120]}.")
            if producer:
                metadata_observations.append(f"PDF producer reported: {producer[:120]}.")
            if creation_date:
                metadata_observations.append(f"Creation timestamp: {creation_date[:60]}.")
            if mod_date and creation_date and mod_date != creation_date:
                metadata_observations.append(
                    "Modification date differs from creation date, indicating the PDF was edited or re-saved."
                )
            tool_blob = f"{creator} {producer}".lower()
            if any(t in tool_blob for t in ("canva", "ilovepdf", "smallpdf", "sejda", "online2pdf", "fpdf", "reportlab", "weasyprint")):
                consistency_findings.append(
                    "PDF producer/creator indicates a lightweight design or online conversion tool rather than a typical HR/ATS suite."
                )
    else:
        metadata_observations.append(
            "PDF metadata is not applicable for .docx files; structural and writing-style checks were used."
        )

    # 8. Cautious likelihood & confidence synthesis (explicit Inconclusive safeguard)
    if word_count < MIN_WORDS_FOR_STYLE_ANALYSIS:
        likelihood_level = "inconclusive"
        confidence = "insufficient_data"
        summary = (
            f"Inconclusive: only {word_count} readable words were extracted (minimum "
            f"{MIN_WORDS_FOR_STYLE_ANALYSIS} words recommended for style analysis). "
            "Metadata and consistency observations are still listed below."
        )
    else:
        net = ai_score - human_score
        if abs(net) < 12 and len(ai_indicators) > 0 and len(human_indicators) > 0:
            likelihood_level = "inconclusive"
            confidence = "low"
            summary = (
                "Inconclusive: the document shows a mix of templated/AI-like phrasing and human-edited "
                "details. Writing style alone cannot reliably distinguish standard HR templates from AI drafts."
            )
        elif net >= 32:
            likelihood_level = "elevated"
            confidence = "moderate" if word_count >= 250 else "low"
            summary = (
                "Elevated AI-like or heavily templated patterns detected. This does not prove the offer is fake "
                "or AI-written—legitimate companies also use templates—so verify sender and role independently."
            )
        elif net >= 14:
            likelihood_level = "mixed"
            confidence = "low"
            summary = (
                "Moderate/mixed signals detected: some generic phrasing or uniformity appears alongside "
                "standard offer details. Treat as a minor verification prompt rather than proof of AI authorship."
            )
        else:
            likelihood_level = "lower"
            confidence = "moderate" if word_count >= 250 else "low"
            summary = (
                "Lower likelihood of AI-generated phrasing based on writing variation and concrete details. "
                "Still verify company authenticity independently, as human-written offers can also be fraudulent."
            )

    if not ai_indicators:
        ai_indicators.append("No strong AI-style phrasing or repetition patterns stood out.")
    if not human_indicators:
        human_indicators.append("Limited concrete human-edited cues were detected in the extracted text.")
    if not consistency_findings:
        consistency_findings.append("No obvious template placeholder or formatting inconsistencies detected.")

    return {
        "likelihood_level": likelihood_level,
        "confidence": confidence,
        "word_count": word_count,
        "summary": summary,
        "ai_indicators": ai_indicators[:6],
        "human_indicators": human_indicators[:6],
        "metadata_observations": metadata_observations[:6],
        "consistency_findings": consistency_findings[:6],
        "supporting_evidence": supporting_evidence[:6],
        "disclaimer": (
            "Authorship likelihood is strictly an estimate based on writing style, template cues, and "
            "available metadata. It cannot conclusively prove whether text was AI-generated or human-written."
        ),
        "analyzer_source": "python_fastapi",
    }
