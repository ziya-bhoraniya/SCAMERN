import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileImage,
  FileText,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ACCEPT_ATTRIBUTE,
  DocumentExtractionError,
  DocumentExtractionResult,
  extractTextFromDocument,
  formatFileSize,
  getFormatDisplayLabel,
} from '../lib/documentExtractor';

interface OfferLetterUploadProps {
  value: DocumentExtractionResult | null;
  onChange: (result: DocumentExtractionResult | null) => void;
  onExtractingChange?: (extracting: boolean) => void;
  disabled?: boolean;
  heading?: string;
  description?: string;
  optional?: boolean;
}

export function OfferLetterUpload({
  value,
  onChange,
  onExtractingChange,
  disabled = false,
  heading = 'Upload Offer Letter or Screenshot',
  description = 'Upload your offer letter document or image directly. SCAMERN extracts readable details, flags missing information, and assesses risk signals automatically.',
  optional = false,
}: OfferLetterUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageLabel, setStageLabel] = useState('Preparing file...');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const setExtracting = (next: boolean) => {
    setIsExtracting(next);
    onExtractingChange?.(next);
  };

  const releasePreviousPreview = (prev: DocumentExtractionResult | null) => {
    if (prev?.imagePreviewUrl && typeof URL !== 'undefined') {
      try {
        URL.revokeObjectURL(prev.imagePreviewUrl);
      } catch {
        // Ignore revocation errors
      }
    }
  };

  const processFile = async (file: File) => {
    setUploadError(null);
    setProgress(8);
    setStageLabel('Validating file format and size...');
    setExtracting(true);
    try {
      const result = await extractTextFromDocument(file, (percent, stage) => {
        setProgress(percent);
        setStageLabel(stage);
      });
      releasePreviousPreview(value);
      onChange(result);
    } catch (error) {
      if (error instanceof DocumentExtractionError) {
        setUploadError(error.message);
      } else {
        setUploadError(
          'Could not read the selected file. Please upload a valid PDF, DOC, DOCX, TXT, RTF, JPG, JPEG, PNG, or WEBP file.'
        );
      }
    } finally {
      setExtracting(false);
      setProgress(0);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled && !isExtracting) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled || isExtracting) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleOpenPicker = () => {
    if (!disabled && !isExtracting) {
      inputRef.current?.click();
    }
  };

  const handleRemove = () => {
    setUploadError(null);
    releasePreviousPreview(value);
    onChange(null);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const previewSnippet =
    value && !value.isImage && value.extractedText
      ? value.extractedText.slice(0, 220).replace(/\s+/g, ' ').trim()
      : '';

  return (
    <section
      aria-labelledby="offer-letter-upload-heading"
      className="scamern-glass-subtle rounded-2xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h2
            id="offer-letter-upload-heading"
            className="font-display text-base font-bold text-[#172B4D] flex items-center gap-2"
          >
            <FileText className="w-4 h-4 text-[#4169A8]" />
            {heading}
          </h2>
          <p className="mt-1 text-xs text-[#4A5D7A] leading-relaxed">
            {optional ? 'Optional — ' : ''}
            {description}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#254778] shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-[#4169A8]" />
          File format validated
        </span>
      </div>

      <input
        ref={inputRef}
        id="offer-letter-document-input"
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        onChange={handleFileChange}
        disabled={disabled || isExtracting}
        className="sr-only"
      />

      {isExtracting ? (
        <div
          aria-live="polite"
          className="rounded-2xl border border-dashed border-[#4169A8]/70 bg-[#EAF2FF]/65 backdrop-blur-md px-5 py-8 flex flex-col items-center justify-center gap-3 text-center"
        >
          <div className="w-7 h-7 border-2 border-[#C6D7F2] border-t-[#254778] rounded-full animate-spin" />
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-semibold text-[#172B4D]">{stageLabel}</p>
            <p className="text-xs text-[#4A5D7A] tabular-nums">
              {Math.max(8, Math.min(100, Math.round(progress)))}% complete
            </p>
          </div>
          <div
            role="progressbar"
            aria-valuenow={Math.round(progress)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="w-full max-w-xs h-2 rounded-full bg-[#FFFFFF]/80 border border-[#D6E3F8] overflow-hidden"
          >
            <div
              className="h-full rounded-full scamern-progress-fill transition-all duration-300"
              style={{ width: `${Math.max(8, Math.min(100, progress))}%` }}
            />
          </div>
        </div>
      ) : value ? (
        <div className="rounded-2xl border border-[#FFFFFF]/85 bg-[#FFFFFF]/70 backdrop-blur-md shadow-[0_0_0_1px_rgba(65,105,168,0.16),0_8px_20px_-14px_rgba(37,71,120,0.2)] p-4 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {value.isImage && value.imagePreviewUrl ? (
                <div className="w-14 h-14 rounded-xl overflow-hidden border border-[#C6D7F2] bg-[#EAF2FF] shrink-0 shadow-sm">
                  <img
                    src={value.imagePreviewUrl}
                    alt={`Preview of ${value.fileName}`}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#EAF2FF] border border-[#C6D7F2] flex items-center justify-center shrink-0 shadow-sm">
                  {value.isImage ? (
                    <FileImage className="w-5 h-5 text-[#4169A8]" />
                  ) : (
                    <FileText className="w-5 h-5 text-[#4169A8]" />
                  )}
                </div>
              )}

              <div className="min-w-0">
                <p
                  title={value.fileName}
                  className="text-sm font-semibold text-[#172B4D] truncate"
                >
                  {value.fileName}
                </p>
                <p className="text-xs text-[#4A5D7A] tabular-nums">
                  {getFormatDisplayLabel(value.fileType)} · {formatFileSize(value.fileSize)}
                  {value.isImage
                    ? value.imageWidth && value.imageHeight
                      ? ` · ${value.imageWidth}×${value.imageHeight}px · Ready for AI vision`
                      : ' · Ready for AI vision'
                    : value.pageCount
                    ? ` · ${value.pageCount} ${value.pageCount === 1 ? 'page' : 'pages'}`
                    : ` · ${value.wordCount} words`}
                  {value.truncated ? ' (first portion analyzed)' : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={disabled}
                onClick={handleOpenPicker}
                className="scamern-btn-secondary py-1.5 px-3 text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Replace
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={handleRemove}
                className="scamern-btn-danger py-1.5 px-3"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            </div>
          </div>

          {value.isImage && value.imagePreviewUrl && (
            <div className="rounded-xl border border-[#D6E3F8] bg-[#F5F8FF]/80 p-2.5">
              <img
                src={value.imagePreviewUrl}
                alt={`Uploaded offer letter screenshot: ${value.fileName}`}
                className="max-h-56 w-auto mx-auto rounded-lg object-contain"
              />
            </div>
          )}

          {previewSnippet && (
            <div className="rounded-xl border border-[#D6E3F8]/80 bg-[#F5F8FF]/75 px-3.5 py-2.5">
              <p className="text-[11px] font-semibold text-[#4169A8] mb-1">
                Extracted Text Preview
              </p>
              <p className="text-xs text-[#4A5D7A] leading-relaxed line-clamp-3">
                {previewSnippet}
                {value.extractedText.length > 220 ? '…' : ''}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload offer letter document or image"
          onClick={handleOpenPicker}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              handleOpenPicker();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-2xl border border-dashed px-5 py-8 flex flex-col items-center justify-center gap-3.5 text-center transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4169A8] ${
            isDragging
              ? 'border-[#254778] bg-[#EAF2FF]/85 shadow-[inset_0_0_24px_rgba(65,105,168,0.12)]'
              : 'border-[#9FB8DE] bg-[#FFFFFF]/55 hover:border-[#4169A8] hover:bg-[#EAF2FF]/55'
          }`}
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FFFFFF] to-[#EAF2FF] border border-[#FFFFFF]/90 flex items-center justify-center shadow-[0_0_0_1px_rgba(65,105,168,0.16),0_10px_22px_-10px_rgba(37,71,120,0.34)]">
            <Upload className="w-5 h-5 text-[#254778]" />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-[#172B4D]">
              Drag &amp; drop your offer letter or screenshot here
            </p>
            <p className="text-xs text-[#4A5D7A]">
              Documents: <span className="font-mono font-medium text-[#254778]">PDF · DOC · DOCX · TXT · RTF</span> (max 10 MB)
            </p>
            <p className="text-xs text-[#4A5D7A]">
              Images: <span className="font-mono font-medium text-[#254778]">JPG · JPEG · PNG · WEBP</span> (max 6 MB)
            </p>
          </div>
          <button
            type="button"
            disabled={disabled || isExtracting}
            onClick={(event) => {
              event.stopPropagation();
              handleOpenPicker();
            }}
            className="scamern-btn-secondary py-2 px-4 text-xs mt-1"
          >
            Browse Files
          </button>
        </div>
      )}

      {uploadError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#FEF2F2]/90 border border-[#F5C7C7] text-xs sm:text-sm text-[#9B1C1C] flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{uploadError}</span>
        </div>
      )}
    </section>
  );
}
