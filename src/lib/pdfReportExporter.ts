import { AnalysisReport, CautionLevel, SignalFinding } from '../types';
import { getLevelLabel } from './analyzer';
import {
  getAuthenticityLabel,
  getConfidenceLabel,
} from './authenticityAnalyzer';
import { parseStoredOfferDetails } from './offerDetailsExtractor';

type RGB = [number, number, number];

const COLORS = {
  navyPrimary: [65, 105, 168] as RGB,
  navyAccent: [37, 71, 120] as RGB,
  navyText: [23, 43, 77] as RGB,
  mutedText: [74, 93, 122] as RGB,
  subtleText: [90, 107, 134] as RGB,
  softBlue: [234, 242, 255] as RGB,
  cardBlue: [245, 248, 255] as RGB,
  borderBlue: [214, 227, 248] as RGB,
  white: [255, 255, 255] as RGB,
};

function getTierPalette(level: CautionLevel): {
  text: RGB;
  bar: RGB;
  bg: RGB;
  border: RGB;
} {
  if (level === 'high_caution') {
    return {
      text: [155, 28, 28],
      bar: [220, 38, 38],
      bg: [254, 242, 242],
      border: [245, 199, 199],
    };
  }
  if (level === 'needs_review') {
    return {
      text: [154, 91, 10],
      bar: [217, 119, 6],
      bg: [255, 248, 235],
      border: [240, 217, 173],
    };
  }
  return {
    text: [15, 118, 110],
    bar: [13, 148, 136],
    bg: [236, 253, 248],
    border: [184, 230, 218],
  };
}

/**
 * Normalizes Unicode punctuation/symbols so jsPDF's built-in Helvetica font
 * renders clean text with zero missing glyphs, and strips any email local-parts
 * so personal email addresses never appear in exported PDFs.
 */
export function sanitizePdfText(raw: string): string {
  return raw
    .replace(/[a-zA-Z0-9._%+-]+@([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/g, 'domain: $1')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/\u2022/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u20B9/g, 'INR ')
    .replace(/\u20AC/g, 'EUR ')
    .replace(/\u00A3/g, 'GBP ')
    // Strip control chars and unsupported non-Latin-1 glyphs
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .trim();
}

export function getSafePdfFilename(report: AnalysisReport): string {
  const companySlug = report.input.companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const safeId = report.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return `SCAMERN-${companySlug || 'report'}-${safeId || 'analysis'}.pdf`;
}

export async function generateReportPdfDoc(report: AnalysisReport) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297 mm
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2; // 178 mm
  const bottomLimit = pageHeight - 18;
  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 18 : 13);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...COLORS.navyText);
    doc.text(sanitizePdfText(title), marginX, y);
    y += 2;
    doc.setDrawColor(...COLORS.navyPrimary);
    doc.setLineWidth(0.5);
    doc.line(marginX, y, marginX + 18, y);
    y += 4;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.subtleText);
      const subLines = doc.splitTextToSize(sanitizePdfText(subtitle), contentWidth);
      doc.text(subLines, marginX, y);
      y += subLines.length * 3.8 + 2.5;
    }
  };

  const drawFindingCard = (finding: SignalFinding) => {
    const tier = getTierPalette(finding.level);
    const padX = 4;
    const innerWidth = contentWidth - padX * 2 - 2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const titleLines = doc.splitTextToSize(sanitizePdfText(finding.title), innerWidth);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const obsLines = doc.splitTextToSize(
      sanitizePdfText(finding.observation),
      innerWidth
    );

    const actionText = `Recommended check: ${sanitizePdfText(finding.recommendedAction)}`;
    const actionLines = doc.splitTextToSize(actionText, innerWidth);

    const cardHeight =
      5 + // top padding + category line
      4.5 +
      titleLines.length * 4.2 +
      1.8 +
      obsLines.length * 3.7 +
      2 +
      actionLines.length * 3.6 +
      4; // bottom padding

    ensureSpace(cardHeight + 3);

    doc.setFillColor(...COLORS.cardBlue);
    doc.setDrawColor(...COLORS.borderBlue);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, y, contentWidth, cardHeight, 2, 2, 'FD');

    // Left accent bar reflecting severity tier
    doc.setFillColor(...tier.bar);
    doc.roundedRect(marginX, y, 1.8, cardHeight, 1, 1, 'F');

    let cy = y + 5.2;
    const tx = marginX + padX + 1.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.subtleText);
    doc.text(sanitizePdfText(finding.category).toUpperCase(), tx, cy);

    doc.setTextColor(...tier.text);
    const levelText = getLevelLabel(finding.level);
    const levelWidth = doc.getTextWidth(levelText);
    doc.text(levelText, marginX + contentWidth - padX - levelWidth, cy);

    cy += 4.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.navyText);
    doc.text(titleLines, tx, cy);
    cy += titleLines.length * 4.2 + 1.6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.mutedText);
    doc.text(obsLines, tx, cy);
    cy += obsLines.length * 3.7 + 1.8;

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.navyAccent);
    doc.text(actionLines, tx, cy);

    y += cardHeight + 3;
  };

  // Document metadata (explicitly excludes user email, UID, and Firebase config)
  doc.setProperties({
    title: `SCAMERN Risk Report - ${sanitizePdfText(report.input.companyName)}`,
    subject: 'Internship and Job Offer Risk Assessment',
    creator: 'SCAMERN',
  });

  // 1. Top Branded Header Banner
  doc.setFillColor(...COLORS.navyAccent);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(...COLORS.navyPrimary);
  doc.rect(0, 27.5, pageWidth, 2.5, 'F');

  // Simple shield mark
  doc.setFillColor(...COLORS.white);
  doc.roundedRect(marginX, 7.5, 11, 11, 2.2, 2.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.navyAccent);
  doc.text('S', marginX + 3.9, 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...COLORS.white);
  doc.text('SCAMERN', marginX + 14.5, 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.softBlue);
  doc.text('Opportunity Risk Assessment Report', marginX + 14.5, 18.8);

  // Right-aligned Report ID & Analysis Date
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.white);
  const dateLabel = `Analysis Date: ${sanitizePdfText(report.createdAt)}`;
  doc.text(dateLabel, pageWidth - marginX, 12.8, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.softBlue);
  doc.text(`Report ID: ${sanitizePdfText(report.id)}`, pageWidth - marginX, 17.8, {
    align: 'right',
  });

  y = 40;

  // 2. Opportunity Overview
  const formatFromReport = report.fileFormat ? report.fileFormat.toUpperCase() : null;
  const isOfferLetterSource =
    Boolean(formatFromReport) ||
    report.input.sourcePlatform.toLowerCase().includes('offer letter');
  const formatToken =
    formatFromReport ||
    (isOfferLetterSource ? report.input.sourcePlatform.split(' ')[0].toUpperCase() : '');
  const typeLabel = isOfferLetterSource
    ? `${report.input.kind === 'internship' ? 'Internship' : 'Job'} Offer Letter${formatToken ? ` (${formatToken})` : ''}`
    : report.input.kind === 'internship'
    ? 'Internship Analysis'
    : 'Job Offer Analysis';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.navyPrimary);
  doc.text(typeLabel.toUpperCase(), marginX, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...COLORS.navyText);
  const companyLines = doc.splitTextToSize(
    sanitizePdfText(report.input.companyName),
    contentWidth
  );
  doc.text(companyLines, marginX, y);
  y += companyLines.length * 6.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.mutedText);
  const roleText = report.input.compensation
    ? `${sanitizePdfText(report.input.roleTitle)} | ${sanitizePdfText(report.input.compensation)}`
    : sanitizePdfText(report.input.roleTitle);
  const roleLines = doc.splitTextToSize(roleText, contentWidth);
  doc.text(roleLines, marginX, y);
  y += roleLines.length * 5;

  if (report.fileName) {
    const sizeLabel =
      typeof report.fileSize === 'number' && report.fileSize > 0
        ? report.fileSize >= 1024 * 1024
          ? `${(report.fileSize / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(report.fileSize / 1024))} KB`
        : '';
    const fileLine = `Original file: ${sanitizePdfText(report.fileName)}${
      formatToken ? ` (${formatToken}${sizeLabel ? `, ${sizeLabel}` : ''})` : ''
    }`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.subtleText);
    const fLines = doc.splitTextToSize(fileLine, contentWidth);
    doc.text(fLines, marginX, y + 1);
    y += fLines.length * 3.8 + 1.5;
  }
  y += 4;

  // 3. Overall Risk Score & Final Assessment Card
  const tier = getTierPalette(report.overallLevel);
  const summaryText = sanitizePdfText(report.overallSummary);
  const disclaimerText = sanitizePdfText(report.disclaimer);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const summaryLines = doc.splitTextToSize(summaryText, contentWidth - 12);
  doc.setFontSize(7.5);
  const disclaimerLines = doc.splitTextToSize(disclaimerText, contentWidth - 12);

  const riskCardHeight =
    26 + summaryLines.length * 4 + disclaimerLines.length * 3.3 + 5;

  ensureSpace(riskCardHeight + 6);
  doc.setFillColor(...tier.bg);
  doc.setDrawColor(...tier.border);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentWidth, riskCardHeight, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.subtleText);
  doc.text('OVERALL RISK INDICATOR', marginX + 6, y + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(...tier.text);
  doc.text(`${report.riskPercentage}%`, marginX + 6, y + 16.5);

  const pctWidth = doc.getTextWidth(`${report.riskPercentage}%`);
  doc.setFontSize(12);
  doc.text(getLevelLabel(report.overallLevel), marginX + 9 + pctWidth, y + 15.2);

  // Right-side legend
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLORS.subtleText);
  doc.text('0-30% Lower Risk  |  31-60% Needs Caution  |  61-100% High Risk', pageWidth - marginX - 6, y + 15.2, {
    align: 'right',
  });

  // Progress bar
  const barX = marginX + 6;
  const barY = y + 20;
  const barW = contentWidth - 12;
  doc.setFillColor(...COLORS.white);
  doc.setDrawColor(...COLORS.borderBlue);
  doc.roundedRect(barX, barY, barW, 3.2, 1.5, 1.5, 'FD');
  const fillW = Math.max(2, (barW * Math.max(0, Math.min(100, report.riskPercentage))) / 100);
  doc.setFillColor(...tier.bar);
  doc.roundedRect(barX, barY, fillW, 3.2, 1.5, 1.5, 'F');

  let ry = barY + 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.navyText);
  doc.text(summaryLines, barX, ry);
  ry += summaryLines.length * 4 + 2.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.subtleText);
  doc.text(disclaimerLines, barX, ry);

  y += riskCardHeight + 9;

  // 4. Extracted Offer Details (Direct Upload Reports)
  const extractedRows = parseStoredOfferDetails(report.input.offerSummary);
  if (extractedRows && extractedRows.length > 0) {
    drawSectionHeading(
      'Extracted Offer Details',
      'Parsed automatically from the uploaded document. Email usernames and phone numbers are redacted for privacy.'
    );
    const colGap = 4;
    const colWidth = (contentWidth - colGap) / 2;

    for (let i = 0; i < extractedRows.length; i += 2) {
      const left = extractedRows[i];
      const right = extractedRows[i + 1];

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const leftLines = doc.splitTextToSize(sanitizePdfText(left.value), colWidth - 6);
      const rightLines = right
        ? doc.splitTextToSize(sanitizePdfText(right.value), colWidth - 6)
        : [];
      const rowHeight = Math.max(leftLines.length, rightLines.length, 1) * 3.8 + 8.5;

      ensureSpace(rowHeight + 2.5);

      const drawCell = (
        row: typeof left,
        lines: string[],
        x: number
      ) => {
        if (row.missing) {
          doc.setFillColor(255, 248, 235);
          doc.setDrawColor(240, 217, 173);
        } else {
          doc.setFillColor(...COLORS.white);
          doc.setDrawColor(...COLORS.borderBlue);
        }
        doc.setLineWidth(0.25);
        doc.roundedRect(x, y, colWidth, rowHeight, 1.8, 1.8, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(...COLORS.subtleText);
        doc.text(sanitizePdfText(row.label).toUpperCase(), x + 3, y + 4.3);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        if (row.missing) {
          doc.setTextColor(154, 91, 10);
        } else {
          doc.setTextColor(...COLORS.navyText);
        }
        doc.text(lines, x + 3, y + 8.5);
      };

      drawCell(left, leftLines, marginX);
      if (right) {
        drawCell(right, rightLines, marginX + colWidth + colGap);
      }

      y += rowHeight + 2.5;
    }

    y += 5;
  }

  // 5. Verification & Suspicious Indicators Split (fix doc-* grouping)
  const isDocFinding = (id: string) => id.startsWith('pdf-') || id.startsWith('doc-');
  const documentFindings = report.findings.filter((f) => isDocFinding(f.id));
  const coreFindings = report.findings.filter((f) => !isDocFinding(f.id));

  if (documentFindings.length > 0) {
    drawSectionHeading(
      'Offer Letter Document Findings',
      'Findings derived from extracted offer letter text. The original uploaded file was not stored.'
    );
    for (const finding of documentFindings) {
      drawFindingCard(finding);
    }
    y += 4;
  }

  if (coreFindings.length > 0) {
    drawSectionHeading('Suspicious Indicators & Verification Findings');
    for (const finding of coreFindings) {
      drawFindingCard(finding);
    }
    y += 4;
  }

  // 5b. Gemini AI Fraud Assessment Summary
  if (report.aiAssessment) {
    const ai = report.aiAssessment;
    drawSectionHeading(
      'Section A: Gemini AI Fraud Assessment',
      ai.status === 'available'
        ? `Model: ${ai.model} | ${getConfidenceLabel(ai.confidence)}`
        : 'Server-side Gemini AI fraud assessment status'
    );

    const scoreLine =
      ai.status === 'available' && ai.fraudLikelihoodScore !== null
        ? `AI Fraud Likelihood: ${ai.fraudLikelihoodScore}% (${ai.predictionLabel})  |  Rule-Based Score: ${ai.ruleBasedScore}%  |  Combined Score: ${ai.combinedScore}%`
        : `Status: ${ai.predictionLabel} - ${ai.note}`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    const aiScoreLines = doc.splitTextToSize(
      sanitizePdfText(scoreLine),
      contentWidth - 10
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    const summaryBlockLines =
      ai.status === 'available' && ai.summary
        ? doc.splitTextToSize(sanitizePdfText(ai.summary), contentWidth - 10)
        : [];
    const warningLines =
      ai.status === 'available' && ai.keyWarningSigns.length > 0
        ? doc.splitTextToSize(
            sanitizePdfText(`Key AI warning signs: ${ai.keyWarningSigns.join('; ')}`),
            contentWidth - 10
          )
        : [];

    const aiCardH =
      8 +
      aiScoreLines.length * 4 +
      (summaryBlockLines.length > 0 ? summaryBlockLines.length * 3.8 + 2 : 0) +
      (warningLines.length > 0 ? warningLines.length * 3.7 + 2 : 0);
    ensureSpace(aiCardH + 4);

    doc.setFillColor(...COLORS.cardBlue);
    doc.setDrawColor(...COLORS.borderBlue);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, y, contentWidth, aiCardH, 2, 2, 'FD');

    let ay = y + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...COLORS.navyText);
    doc.text(aiScoreLines, marginX + 5, ay);
    ay += aiScoreLines.length * 4 + 1.5;

    if (summaryBlockLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(...COLORS.navyText);
      doc.text(summaryBlockLines, marginX + 5, ay);
      ay += summaryBlockLines.length * 3.8 + 1.8;
    }

    if (warningLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.mutedText);
      doc.text(warningLines, marginX + 5, ay);
    }
    y += aiCardH + 7;
  }

  // 5c. Document Authenticity Assessment (AI-Generated Content Likelihood)
  if (report.authenticityAssessment) {
    const auth = report.authenticityAssessment;
    const authSource = auth.source === 'gemini_ai' ? 'Gemini AI' : 'Local analysis';
    drawSectionHeading(
      'Section B: Document Authenticity Assessment',
      `${getAuthenticityLabel(auth.likelihoodLevel)} | ${getConfidenceLabel(auth.confidence)} | ${auth.wordCount} words | ${authSource}`
    );

    const blocks: Array<{ label: string; lines: string[] }> = [
      { label: 'Assessment Summary', lines: [auth.summary] },
      { label: 'AI-Like Writing Indicators', lines: auth.aiIndicators },
      { label: 'Human-Written Indicators', lines: auth.humanIndicators },
      { label: 'Document Consistency Findings', lines: auth.consistencyFindings },
      { label: 'PDF Metadata Observations', lines: auth.metadataObservations },
    ];
    if (auth.supportingEvidence.length > 0) {
      blocks.push({ label: 'Supporting Evidence', lines: auth.supportingEvidence });
    }
    blocks.push({ label: 'Authorship Disclaimer', lines: [auth.disclaimer] });

    for (const block of blocks) {
      const joined = block.lines.map((l) => `- ${sanitizePdfText(l)}`).join('\n');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.3);
      const wrapped = doc.splitTextToSize(joined, contentWidth - 10);
      const bh = 9 + wrapped.length * 3.7;
      ensureSpace(bh + 2.5);

      doc.setFillColor(...COLORS.white);
      doc.setDrawColor(...COLORS.borderBlue);
      doc.setLineWidth(0.25);
      doc.roundedRect(marginX, y, contentWidth, bh, 1.8, 1.8, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.navyAccent);
      doc.text(block.label.toUpperCase(), marginX + 4, y + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.3);
      doc.setTextColor(...COLORS.mutedText);
      doc.text(wrapped, marginX + 4, y + 9);
      y += bh + 2.5;
    }
    y += 4;
  }

  // 5d. Experimental AI-Writing Indicator (PDF Offer Letters Only, separate from risk & authenticity)
  if (report.fileFormat === 'pdf' && report.aiWritingIndicator) {
    const aiw = report.aiWritingIndicator;
    drawSectionHeading(
      'AI-Writing Indicator (Experimental)',
      `Estimated Category: ${aiw.label} | Informational Only`
    );

    const lines: string[] = [];
    if (aiw.explanation) {
      lines.push(sanitizePdfText(aiw.explanation));
    }
    lines.push(sanitizePdfText(aiw.notice));
    const joined = lines.join('\n\n');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    const wrapped = doc.splitTextToSize(joined, contentWidth - 10);
    const bh = 9 + wrapped.length * 3.7;
    ensureSpace(bh + 4);

    doc.setFillColor(...COLORS.softBlue);
    doc.setDrawColor(...COLORS.borderBlue);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, y, contentWidth, bh, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...COLORS.navyAccent);
    doc.text('AI-WRITING INDICATOR - INFORMATIONAL ONLY', marginX + 4, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(...COLORS.navyText);
    doc.text(wrapped, marginX + 4, y + 9);
    y += bh + 6;
  }

  // 6. Section C: Final Assessment & Recommended Verification Steps
  if (report.verificationChecklist.length > 0) {
    drawSectionHeading('Section C: Final Assessment & Verification Steps');
    report.verificationChecklist.forEach((step, idx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      const stepLines = doc.splitTextToSize(
        sanitizePdfText(step),
        contentWidth - 8
      );
      const itemHeight = stepLines.length * 4 + 2.2;
      ensureSpace(itemHeight);

      doc.setDrawColor(...COLORS.navyPrimary);
      doc.setLineWidth(0.3);
      doc.rect(marginX + 0.5, y - 2.6, 3.2, 3.2);

      doc.setTextColor(...COLORS.navyText);
      doc.text(stepLines, marginX + 6.5, y);
      y += itemHeight;

      if (idx === report.verificationChecklist.length - 1) {
        y += 2;
      }
    });
  }

  // 7. Consistent Footer on Every Page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...COLORS.borderBlue);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.subtleText);
    doc.text(
      'SCAMERN | Private risk assessment report - verify all opportunities independently.',
      marginX,
      pageHeight - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }

  return doc;
}

export async function downloadReportPdf(report: AnalysisReport): Promise<void> {
  const doc = await generateReportPdfDoc(report);
  const filename = getSafePdfFilename(report);
  doc.save(filename);
}
