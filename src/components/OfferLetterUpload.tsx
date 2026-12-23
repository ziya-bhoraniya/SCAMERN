import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileText,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DocumentExtractionError,
  DocumentExtractionResult,
  extractTextFromDocument,
  formatFileSize,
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
  heading = 'Upload Offer Letter (PDF / DOCX)',
  description = 'Upload your offer letter directly. SCAMERN extracts key details, flags missing information, and checks for fraud indicators automatically.',
  optional = false,
}: OfferLetterUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const setExtracting = (next: boolean) => {
    setIsExtracting(next);
    onExtractingChange?.(next);
  };

  const processFile = async (file: File) => {
    setUploadError(null);
    setExtracting(true);
    try {
      const result = await extractTextFromDocument(file);
      onChange(result);
    } catch (error) {
      if (error instanceof DocumentExtractionError) {
        setUploadError(error.message);
      } else {
        setUploadError(
          'Could not read the selected file. Please upload a valid PDF or DOCX offer letter.'
        );
      }
    } finally {
      setExtracting(false);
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
    onChange(null);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <section
      aria-labelledby="offer-letter-upload-heading"
      className="rounded-2xl border border-[#D6E3F8] bg-[#FFFFFF] p-5 sm:p-6 space-y-4 shadow-[0_2px_10px_-6px_rgba(65,105,168,0.18)]"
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
          Local browser scan
        </span>
      </div>

      <input
        ref={inputRef}
        id="offer-letter-document-input"
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={handleFileChange}
        disabled={disabled || isExtracting}
        className="sr-only"
      />

      {isExtracting ? (
        <div
          aria-live="polite"
          className="rounded-xl border border-dashed border-[#4169A8] bg-[#EAF2FF] px-5 py-8 flex flex-col items-center justify-center gap-2.5 text-center"
        >
          <div className="w-7 h-7 border-2 border-[#C6D7F2] border-t-[#4169A8] rounded-full animate-spin" />
          <p className="text-sm font-semibold text-[#172B4D]">
            Extracting readable text from your offer letter...
          </p>
          <p className="text-xs text-[#4A5D7A]">
            Your document stays in your browser and is not uploaded.
          </p>
        </div>
      ) : value ? (
        <div className="rounded-xl border border-[#C6D7F2] bg-[#F5F8FF] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EAF2FF] border border-[#C6D7F2] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#4169A8]" />
            </div>
            <div className="min-w-0">
              <p
                title={value.fileName}
                className="text-sm font-semibold text-[#172B4D] truncate"
              >
                {value.fileName}
              </p>
              <p className="text-xs text-[#4A5D7A] tabular-nums">
                {value.fileType.toUpperCase()} · {formatFileSize(value.fileSize)} ·{' '}
                {value.pageCount
                  ? `${value.pageCount} ${value.pageCount === 1 ? 'page' : 'pages'}`
                  : `${value.wordCount} words`}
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
              className="scamern-btn-secondary py-1.5 px-3 text-xs text-[#9B1C1C] border-[#F5C7C7] hover:bg-[#FEF2F2] hover:border-[#E5A3A3]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload Offer Letter PDF or DOCX"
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
          className={`rounded-xl border border-dashed px-5 py-8 flex flex-col items-center justify-center gap-2.5 text-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4169A8] ${
            isDragging
              ? 'border-[#4169A8] bg-[#EAF2FF]'
              : 'border-[#B7CAE8] bg-[#F5F8FF] hover:border-[#4169A8] hover:bg-[#EAF2FF]/70'
          }`}
        >
          <div className="w-12 h-12 rounded-2xl bg-[#FFFFFF] border border-[#D6E3F8] flex items-center justify-center shadow-[0_6px_16px_-8px_rgba(65,105,168,0.28)]">
            <Upload className="w-5 h-5 text-[#4169A8]" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#172B4D]">
              Drop your PDF or DOCX here, or{' '}
              <span className="text-[#4169A8] underline underline-offset-2">
                browse files
              </span>
            </p>
            <p className="mt-1 text-xs text-[#5A6B86]">
              PDF or DOCX only · Max 10 MB · No manual form required
            </p>
          </div>
        </div>
      )}

      {uploadError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[#FEF2F2] border border-[#F5C7C7] text-xs sm:text-sm text-[#9B1C1C] flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{uploadError}</span>
        </div>
      )}
    </section>
  );
}
