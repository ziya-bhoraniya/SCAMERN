import { AiWritingCategory, AiWritingIndicatorResult } from '../types';

export const AI_WRITING_NOTICE =
  'AI-writing detection is experimental and may produce incorrect results. This assessment does not prove whether a document was written by AI or a human.';

const MIN_WORDS_FOR_ASSESSMENT = 100;
const MIN_SENTENCES_FOR_ASSESSMENT = 4;

const AI_STYLE_PHRASES = [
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
  'comprehensive understanding',
  'proven track record',
  'plays a crucial role',
  'it is important to note',
];

const FORMAL_TRANSITIONS = [
  'furthermore',
  'moreover',
  'additionally',
  'consequently',
  'in conclusion',
  'notwithstanding',
  'subsequently',
  'accordingly',
];

function extractWords(text: string): string[] {
  return text.toLowerCase().match(/[a-z']+/g) ?? [];
}

function extractSentences(text: string): string[] {
  return text
    .trim()
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((segment) => segment.trim())
    .filter((segment) => (segment.match(/[A-Za-z0-9]+/g)?.length ?? 0) >= 3);
}

function getCategoryLabel(
  category: AiWritingCategory
): AiWritingIndicatorResult['label'] {
  switch (category) {
    case 'high':
      return 'High';
    case 'moderate':
      return 'Moderate';
    case 'low':
      return 'Low';
    case 'insufficient_text':
      return 'Insufficient Text for Assessment';
  }
}

/**
 * Experimental, informational-only heuristic indicator examining extracted PDF text
 * for writing patterns sometimes associated with AI-generated prose.
 *
 * - NOT plagiarism detection.
 * - Does NOT alter fraud risk scores or document authenticity scores.
 * - Returns no percentage and makes no claim of definitive accuracy.
 */
export function analyzePdfAiWritingIndicator(
  extractedText: string
): AiWritingIndicatorResult {
  const cleaned = (extractedText || '').replace(/\s+/g, ' ').trim();
  const words = extractWords(cleaned);
  const sentences = extractSentences(extractedText || '');

  if (
    words.length < MIN_WORDS_FOR_ASSESSMENT ||
    sentences.length < MIN_SENTENCES_FOR_ASSESSMENT
  ) {
    return {
      category: 'insufficient_text',
      label: 'Insufficient Text for Assessment',
      explanation: null,
      notice: AI_WRITING_NOTICE,
    };
  }

  const lower = cleaned.toLowerCase();
  const observations: string[] = [];
  let signalPoints = 0;

  // 1. Generic AI-associated phrase frequency
  const matchedPhrases = AI_STYLE_PHRASES.filter((phrase) =>
    lower.includes(phrase)
  );
  if (matchedPhrases.length >= 3) {
    signalPoints += 3;
    observations.push(
      'multiple polished, formulaic expressions commonly seen in AI-drafted or templated letters'
    );
  } else if (matchedPhrases.length >= 1) {
    signalPoints += 1;
    observations.push(
      'some standard boilerplate phrasing that appears in both HR templates and AI-assisted drafts'
    );
  }

  // 2. Formal transitional word density
  const transitionHits = FORMAL_TRANSITIONS.filter((term) =>
    new RegExp(`\\b${term.replace(/\s+/g, '\\s+')}\\b`, 'i').test(lower)
  );
  if (transitionHits.length >= 2) {
    signalPoints += 2;
    observations.push('frequent use of formal transitional connectors');
  } else if (transitionHits.length === 1 && words.length < 300) {
    signalPoints += 1;
  }

  // 3. Sentence-length uniformity (low burstiness)
  const lengths = sentences.map((s) => extractWords(s).length).filter((n) => n > 0);
  if (lengths.length >= MIN_SENTENCES_FOR_ASSESSMENT) {
    const mean = lengths.reduce((sum, len) => sum + len, 0) / lengths.length;
    const variance =
      lengths.reduce((sum, len) => sum + (len - mean) ** 2, 0) / lengths.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;

    if (cv < 0.32) {
      signalPoints += 2;
      observations.push('relatively uniform sentence lengths across paragraphs');
    } else if (cv < 0.44) {
      signalPoints += 1;
    }
  }

  // 4. Repetitive sentence starters (two-word openings)
  const openerCounts = new Map<string, number>();
  for (const sentence of sentences) {
    const tokens = extractWords(sentence);
    if (tokens.length >= 2) {
      const opener = `${tokens[0]} ${tokens[1]}`;
      openerCounts.set(opener, (openerCounts.get(opener) ?? 0) + 1);
    }
  }
  const hasRepeatedOpeners = Array.from(openerCounts.values()).some(
    (count) => count >= 3
  );
  if (hasRepeatedOpeners) {
    signalPoints += 1;
    observations.push('repeated sentence-opening patterns');
  }

  // 5. Lexical diversity (adjusted for minimum sample size)
  const uniqueRatio = new Set(words).size / words.length;
  if (words.length >= 120 && uniqueRatio < 0.43) {
    signalPoints += 1;
    observations.push('lower word variety across the extracted text');
  }

  let category: AiWritingCategory;
  if (signalPoints >= 5) {
    category = 'high';
  } else if (signalPoints >= 2) {
    category = 'moderate';
  } else {
    category = 'low';
  }

  let explanation: string;
  if (observations.length > 0) {
    explanation = `Observed writing patterns include ${observations.join(', ')}. These patterns can occur in both AI-assisted drafts and conventional HR templates.`;
  } else {
    explanation =
      'The extracted text shows varied sentence pacing and limited reliance on generic boilerplate phrasing.';
  }

  return {
    category,
    label: getCategoryLabel(category),
    explanation,
    notice: AI_WRITING_NOTICE,
  };
}

const STORAGE_PREFIX = 'scamern:aiw:';

function storageKey(ownerId: string, reportId: string): string {
  return `${STORAGE_PREFIX}${ownerId}:${reportId}`;
}

/**
 * Persists only the non-sensitive category & explanation locally per user/report
 * so revisiting a PDF report from History on the same browser shows the indicator
 * without storing raw PDF text or altering Firestore schemas/security rules.
 */
export function saveAiWritingIndicatorCache(
  ownerId: string,
  reportId: string,
  result: AiWritingIndicatorResult
): void {
  if (typeof window === 'undefined' || !ownerId || !reportId) return;
  try {
    const payload: AiWritingIndicatorResult = {
      category: result.category,
      label: result.label,
      explanation: result.explanation,
      notice: AI_WRITING_NOTICE,
    };
    window.localStorage.setItem(storageKey(ownerId, reportId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function loadAiWritingIndicatorCache(
  ownerId: string,
  reportId: string
): AiWritingIndicatorResult | undefined {
  if (typeof window === 'undefined' || !ownerId || !reportId) return undefined;
  try {
    const raw = window.localStorage.getItem(storageKey(ownerId, reportId));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<AiWritingIndicatorResult>;
    const validCategories: AiWritingCategory[] = [
      'low',
      'moderate',
      'high',
      'insufficient_text',
    ];
    if (!parsed.category || !validCategories.includes(parsed.category)) {
      return undefined;
    }
    return {
      category: parsed.category,
      label: getCategoryLabel(parsed.category),
      explanation:
        typeof parsed.explanation === 'string' && parsed.explanation.trim()
          ? parsed.explanation.trim()
          : null,
      notice: AI_WRITING_NOTICE,
    };
  } catch {
    return undefined;
  }
}

export function removeAiWritingIndicatorCache(
  ownerId: string,
  reportId: string
): void {
  if (typeof window === 'undefined' || !ownerId || !reportId) return;
  try {
    window.localStorage.removeItem(storageKey(ownerId, reportId));
  } catch {
    // Ignore cleanup errors
  }
}
