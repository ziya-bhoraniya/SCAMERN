import {
  AuthenticityAssessment,
  AuthenticityConfidence,
  AuthenticityLikelihood,
  DocumentMetadata,
  SupportedDocumentType,
} from '../types';

const MIN_WORDS_FOR_STYLE_ANALYSIS = 120;

const GENERIC_AI_PHRASES = [
  'we are pleased to extend',
  'we are thrilled to welcome',
  'delighted to extend',
  'dynamic and fast-paced',
  'leverage your skills',
  'foster a culture',
  'make a meaningful impact',
  'look forward to your contributions',
  'pivotal role',
  'tapestry of',
  'seamless transition',
  'exciting opportunity to grow',
  'esteemed organization',
  'valued member of our team',
  'embark on this journey',
  'aligns seamlessly',
];

const TEMPLATE_PLACEHOLDERS: RegExp[] = [
  /\[insert [^\]]+\]/gi,
  /\[company name\]/gi,
  /\[candidate name\]/gi,
  /\[date\]/gi,
  /\[salary\]/gi,
  /<insert [^>]+>/gi,
  /\bTBD\b/g,
  /\bXXXX+\b/g,
];

const FREE_EMAIL_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'proton.me',
  'protonmail.com',
  'icloud.com',
];

const EMAIL_PATTERN = /\b([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g;
const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d)/g;

export function redactDocumentText(raw: string): string {
  return raw
    .replace(EMAIL_PATTERN, '[redacted]@$2')
    .replace(PHONE_PATTERN, '[phone redacted]');
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z']+/g) ?? [];
}

function splitSentences(text: string): string[] {
  return text
    .trim()
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((part) => part.trim())
    .filter((part) => (part.match(/[A-Za-z0-9]+/g)?.length ?? 0) >= 3);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getAuthenticityLabel(level: AuthenticityLikelihood): string {
  switch (level) {
    case 'elevated':
      return 'Elevated AI-Like Patterns';
    case 'mixed':
      return 'Mixed / Moderate Signals';
    case 'lower':
      return 'Lower AI Likelihood';
    case 'inconclusive':
      return 'Inconclusive';
  }
}

export function getConfidenceLabel(confidence: AuthenticityConfidence): string {
  switch (confidence) {
    case 'high':
      return 'High confidence';
    case 'moderate':
      return 'Moderate confidence';
    case 'low':
      return 'Low confidence';
    case 'insufficient_data':
      return 'Insufficient text';
  }
}

/**
 * Deterministic client-side document authenticity & AI-writing-pattern analyzer.
 * Strictly cautious: writing style and metadata cannot conclusively prove AI authorship.
 */
export function analyzeDocumentAuthenticityLocally(params: {
  text: string;
  fileType: SupportedDocumentType;
  metadata?: DocumentMetadata;
  companyName?: string;
  recruiterDomain?: string;
}): AuthenticityAssessment {
  const safeText = redactDocumentText(params.text || '');
  const lower = safeText.toLowerCase();
  const words = tokenize(safeText);
  const wordCount = words.length;
  const sentences = splitSentences(safeText);
  const metadata = params.metadata;

  const aiIndicators: string[] = [];
  const humanIndicators: string[] = [];
  const metadataObservations: string[] = [];
  const consistencyFindings: string[] = [];
  const supportingEvidence: string[] = [];

  let aiScore = 0;
  let humanScore = 0;

  // 1. Generic / AI-style phrasing
  const matchedPhrases = GENERIC_AI_PHRASES.filter((phrase) =>
    lower.includes(phrase)
  );
  if (matchedPhrases.length >= 3) {
    aiScore += 26;
    aiIndicators.push(
      `Multiple polished/generic phrases commonly seen in AI-drafted letters (${matchedPhrases.length} matches).`
    );
    supportingEvidence.push(
      `Matched phrases: ${matchedPhrases.slice(0, 5).join(', ')}.`
    );
  } else if (matchedPhrases.length >= 1) {
    aiScore += 10;
    aiIndicators.push(
      `Contains standard boilerplate phrase(s) (${matchedPhrases.length} match), also common in HR templates.`
    );
    supportingEvidence.push(
      `Matched phrase(s): ${matchedPhrases.slice(0, 3).join(', ')}.`
    );
  } else if (wordCount >= MIN_WORDS_FOR_STYLE_ANALYSIS) {
    humanScore += 12;
    humanIndicators.push('Low reliance on overly generic AI-style stock phrasing.');
  }

  // 2. Sentence-length variance (burstiness)
  const sentenceLengths = sentences.map((s) => tokenize(s).length);
  if (sentenceLengths.length >= 4) {
    const mean =
      sentenceLengths.reduce((acc, len) => acc + len, 0) / sentenceLengths.length;
    const variance =
      sentenceLengths.reduce((acc, len) => acc + (len - mean) ** 2, 0) /
      sentenceLengths.length;
    const ratio = mean > 0 ? Math.sqrt(variance) / mean : 0;
    const burstiness = Number(ratio.toFixed(2));
    if (burstiness < 0.34) {
      aiScore += 20;
      aiIndicators.push(
        'Uniform sentence lengths (low burstiness) typical of generated or heavily templated prose.'
      );
      supportingEvidence.push(
        `Sentence-length variation ratio: ${burstiness} (average ${mean.toFixed(1)} words/sentence).`
      );
    } else if (burstiness > 0.58) {
      humanScore += 18;
      humanIndicators.push(
        'Natural variation in sentence length and pacing typical of human-edited correspondence.'
      );
      supportingEvidence.push(
        `Sentence-length variation ratio: ${burstiness} across ${sentences.length} sentences.`
      );
    }
  }

  // 3. Repetitive starters & lexical diversity
  if (wordCount >= 50) {
    const uniqueRatio = Number((new Set(words).size / wordCount).toFixed(2));
    const starters = new Map<string, number>();
    for (const sentence of sentences) {
      const tokens = tokenize(sentence);
      if (tokens.length >= 2) {
        const key = `${tokens[0]} ${tokens[1]}`;
        starters.set(key, (starters.get(key) ?? 0) + 1);
      }
    }
    const repeated = Array.from(starters.entries()).filter(([, count]) => count >= 3);
    if (repeated.length > 0) {
      aiScore += 14;
      aiIndicators.push('Repetitive sentence opening patterns detected across paragraphs.');
      supportingEvidence.push(
        `Repeated starters: ${repeated
          .slice(0, 3)
          .map(([k, v]) => `"${k}" (${v}x)`)
          .join(', ')}.`
      );
    }

    if (uniqueRatio < 0.42 && wordCount >= MIN_WORDS_FOR_STYLE_ANALYSIS) {
      aiScore += 10;
      aiIndicators.push(
        'Lower lexical diversity suggesting repetitive template or generated phrasing.'
      );
      supportingEvidence.push(`Unique-word ratio: ${uniqueRatio}.`);
    } else if (uniqueRatio > 0.56 && wordCount >= MIN_WORDS_FOR_STYLE_ANALYSIS) {
      humanScore += 12;
      humanIndicators.push(
        'Higher lexical variety consistent with role-specific manual drafting.'
      );
      supportingEvidence.push(`Unique-word ratio: ${uniqueRatio}.`);
    }
  }

  // 4. Template placeholder artifacts & formatting anomalies
  const placeholders = new Set<string>();
  for (const pattern of TEMPLATE_PLACEHOLDERS) {
    const matches = safeText.match(pattern);
    if (matches) {
      matches.forEach((m) => placeholders.add(m));
    }
  }
  if (placeholders.size > 0) {
    aiScore += 18;
    consistencyFindings.push(
      'Unfilled template placeholder(s) found inside the offer letter.'
    );
    supportingEvidence.push(
      `Placeholder artifact(s): ${Array.from(placeholders).slice(0, 4).join(', ')}.`
    );
  }

  if (/(!{2,}|[A-Z]{5,}\s+[A-Z]{5,}\s+[A-Z]{5,})/.test(safeText)) {
    consistencyFindings.push(
      'Unusual capitalization or repeated exclamation marks deviate from standard HR formatting.'
    );
  }

  // 5. Company & recruiter domain consistency
  const domainsFound = Array.from(
    new Set(
      Array.from(safeText.matchAll(EMAIL_PATTERN)).map((match) =>
        match[2].toLowerCase()
      )
    )
  ).sort();

  if (params.recruiterDomain && domainsFound.length > 0) {
    const cleanDomain = params.recruiterDomain.toLowerCase().trim();
    if (
      domainsFound.some(
        (d) => d !== cleanDomain && !FREE_EMAIL_DOMAINS.includes(d)
      )
    ) {
      consistencyFindings.push(
        'Multiple distinct corporate email domains appear inside the document—verify official sender.'
      );
      supportingEvidence.push(
        `Observed email domains: ${domainsFound.slice(0, 4).join(', ')}.`
      );
    }
  }
  if (domainsFound.some((d) => FREE_EMAIL_DOMAINS.includes(d))) {
    consistencyFindings.push(
      'Document references a free webmail domain rather than a verified corporate domain.'
    );
  }

  const company = params.companyName?.trim();
  if (
    company &&
    !['unspecified organization', 'unknown company'].includes(company.toLowerCase())
  ) {
    const matches = safeText.match(new RegExp(escapeRegExp(company), 'gi')) ?? [];
    if (matches.length === 0) {
      consistencyFindings.push(
        'Entered company name does not appear verbatim in the uploaded document text.'
      );
    } else if (matches.length >= 2) {
      humanScore += 6;
      humanIndicators.push(
        'Company name appears consistently multiple times across the document.'
      );
    }
  }

  // 6. Concrete operational / human anchors
  if (
    /\b(signatory|authorized\s+signature|human\s+resources\s+manager|employee\s+handbook|reporting\s+manager)\b/i.test(
      safeText
    )
  ) {
    humanScore += 8;
    humanIndicators.push('Includes standard internal HR/onboarding references.');
  }
  if (/\b(suite|floor|avenue|street|road|park|building|sector|pin|zip)\b/i.test(safeText)) {
    humanScore += 6;
    humanIndicators.push('Includes concrete office location or address cues.');
  }

  // 7. PDF metadata inspection
  if (params.fileType === 'pdf') {
    const hasMeta =
      metadata &&
      Boolean(
        metadata.creator ||
          metadata.producer ||
          metadata.author ||
          metadata.creationDate ||
          metadata.modDate
      );
    if (!hasMeta) {
      metadataObservations.push(
        'PDF metadata fields are empty or stripped (common in re-exported or privacy-scrubbed files).'
      );
    } else {
      if (metadata.creator) {
        metadataObservations.push(`Creator tool reported: ${metadata.creator}.`);
      }
      if (metadata.producer) {
        metadataObservations.push(`PDF producer reported: ${metadata.producer}.`);
      }
      if (metadata.creationDate) {
        metadataObservations.push(`Creation timestamp: ${metadata.creationDate}.`);
      }
      if (
        metadata.modDate &&
        metadata.creationDate &&
        metadata.modDate !== metadata.creationDate
      ) {
        metadataObservations.push(
          'Modification date differs from creation date, indicating the PDF was edited or re-saved.'
        );
      }
      if (metadata.pdfVersion) {
        metadataObservations.push(`PDF format version: ${metadata.pdfVersion}.`);
      }
      const toolBlob = `${metadata.creator ?? ''} ${metadata.producer ?? ''}`.toLowerCase();
      if (
        ['canva', 'ilovepdf', 'smallpdf', 'sejda', 'online2pdf', 'fpdf', 'reportlab', 'weasyprint'].some(
          (tool) => toolBlob.includes(tool)
        )
      ) {
        consistencyFindings.push(
          'PDF producer/creator indicates a lightweight design or online conversion tool rather than a typical HR/ATS suite.'
        );
      }
    }
  } else {
    metadataObservations.push(
      `PDF metadata is not applicable for .${params.fileType} files; structural and writing-style checks were used.`
    );
  }

  // 8. Cautious likelihood & confidence synthesis
  let likelihoodLevel: AuthenticityLikelihood;
  let confidence: AuthenticityConfidence;
  let summary: string;

  if (wordCount < MIN_WORDS_FOR_STYLE_ANALYSIS) {
    likelihoodLevel = 'inconclusive';
    confidence = 'insufficient_data';
    summary = `Inconclusive: only ${wordCount} readable words were extracted (minimum ${MIN_WORDS_FOR_STYLE_ANALYSIS} words recommended for style analysis). Metadata and consistency observations are still listed below.`;
  } else {
    const net = aiScore - humanScore;
    if (Math.abs(net) < 12 && aiIndicators.length > 0 && humanIndicators.length > 0) {
      likelihoodLevel = 'inconclusive';
      confidence = 'low';
      summary =
        'Inconclusive: the document shows a mix of templated/AI-like phrasing and human-edited details. Writing style alone cannot reliably distinguish standard HR templates from AI drafts.';
    } else if (net >= 32) {
      likelihoodLevel = 'elevated';
      confidence = wordCount >= 250 ? 'moderate' : 'low';
      summary =
        'Elevated AI-like or heavily templated patterns detected. This does not prove the offer is fake or AI-written—legitimate companies also use templates—so verify sender and role independently.';
    } else if (net >= 14) {
      likelihoodLevel = 'mixed';
      confidence = 'low';
      summary =
        'Moderate/mixed signals detected: some generic phrasing or uniformity appears alongside standard offer details. Treat as a minor verification prompt rather than proof of AI authorship.';
    } else {
      likelihoodLevel = 'lower';
      confidence = wordCount >= 250 ? 'moderate' : 'low';
      summary =
        'Lower likelihood of AI-generated phrasing based on writing variation and concrete details. Still verify company authenticity independently, as human-written offers can also be fraudulent.';
    }
  }

  if (aiIndicators.length === 0) {
    aiIndicators.push('No strong AI-style phrasing or repetition patterns stood out.');
  }
  if (humanIndicators.length === 0) {
    humanIndicators.push(
      'Limited concrete human-edited cues were detected in the extracted text.'
    );
  }
  if (consistencyFindings.length === 0) {
    consistencyFindings.push(
      'No obvious template placeholder or formatting inconsistencies detected.'
    );
  }

  return {
    likelihoodLevel,
    confidence,
    wordCount,
    summary,
    aiIndicators: aiIndicators.slice(0, 6),
    humanIndicators: humanIndicators.slice(0, 6),
    metadataObservations: metadataObservations.slice(0, 6),
    consistencyFindings: consistencyFindings.slice(0, 6),
    supportingEvidence: supportingEvidence.slice(0, 6),
    disclaimer:
      'Authorship likelihood is strictly an estimate based on writing style, template cues, and available metadata. It cannot conclusively prove whether text was AI-generated or human-written.',
    source: 'local_fallback',
  };
}
