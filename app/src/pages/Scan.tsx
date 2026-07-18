import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Image as ImageIcon, ScanLine, Loader2 } from "lucide-react";
import { uploadAndExtract } from "../lib/api";
import type { ExtractionResult } from "../lib/types";
import { useI18n } from "../lib/i18n";

export interface ProcessingState {
  extraction?: ExtractionResult;
  error?: string;
}

export function Scan() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  function handleFile(f: File | undefined) {
    if (!f) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  }

  function retake() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
  }

  async function usePhoto() {
    if (!file || uploading) return;
    setUploading(true);
    try {
      const extraction = await uploadAndExtract(file);
      const state: ProcessingState = { extraction };
      navigate(`/processing/${extraction.prescriptionId}`, { state });
    } catch {
      const state: ProcessingState = { error: t("scan.uploadError") };
      navigate("/processing/error", { state });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-6 pt-4">
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <input
        ref={galleryInput}
        data-demo="gallery-input"
        type="file"
        accept="image/*"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {previewUrl ? (
        <>
          <div className="w-full overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            <img
              src={previewUrl}
              alt={t("scan.previewAlt")}
              className="max-h-[55vh] w-full object-contain"
            />
          </div>
          <div className="flex w-full gap-3">
            <button
              type="button"
              onClick={retake}
              disabled={uploading}
              className="min-h-[52px] flex-1 rounded-2xl border-2 border-border bg-card text-lg font-extrabold disabled:opacity-50"
            >
              {t("scan.retake")}
            </button>
            <button
              type="button"
              data-demo="use-photo"
              onClick={usePhoto}
              disabled={uploading}
              className="min-h-[52px] flex-1 rounded-2xl bg-primary text-lg font-extrabold text-primary-foreground shadow-sm disabled:opacity-70"
            >
              {uploading ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                  {t("scan.reading")}
                </span>
              ) : (
                t("scan.usePhoto")
              )}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex h-40 w-full flex-col items-center justify-center rounded-3xl border-2 border-dashed border-primary bg-primary-soft/60 text-center">
            <ScanLine className="h-10 w-10 text-primary-strong" aria-hidden />
            <p className="mt-2 max-w-xs px-4 text-base font-semibold text-primary-strong">
              {t("scan.hint")}
            </p>
          </div>

          <button
            type="button"
            onClick={() => cameraInput.current?.click()}
            className="flex min-h-[64px] w-full items-center justify-center gap-3 rounded-2xl bg-primary text-xl font-extrabold text-primary-foreground shadow-md active:scale-[0.99]"
          >
            <Camera className="h-7 w-7" aria-hidden />
            {t("scan.takePhoto")}
          </button>
          <button
            type="button"
            data-demo="gallery"
            onClick={() => galleryInput.current?.click()}
            className="flex min-h-[64px] w-full items-center justify-center gap-3 rounded-2xl border-2 border-primary bg-card text-xl font-extrabold text-primary-strong shadow-sm active:scale-[0.99]"
          >
            <ImageIcon className="h-7 w-7" aria-hidden />
            {t("scan.gallery")}
          </button>
        </>
      )}
    </div>
  );
}
