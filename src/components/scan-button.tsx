"use client";

import { useState } from "react";
import { IconCam } from "./icons";

/**
 * "Scan it from a photo of the page" (prototype .scanbtn). Reads the photo on
 * the phone itself with Tesseract.js: free, and the photo never leaves the
 * device. The first scan downloads the reading engine (about 10 MB, once).
 */
export function ScanButton({ onText }: { onText: (text: string) => void }) {
  const [state, setState] = useState("Scan it from a photo of the page");
  const [busy, setBusy] = useState(false);

  async function scan(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setState("Reading the page… the first scan takes a little longer");
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng");
      const { data } = await worker.recognize(await shrink(file));
      await worker.terminate();
      const text = tidy(data.text);
      if (!text || (data.confidence ?? 0) < 35) {
        setState("Couldn't read that page. Try a sharper, flatter photo.");
      } else {
        onText(text);
        setState("Got it. Trim it down to the line you want to keep.");
      }
    } catch {
      setState("Couldn't scan right now. Type the line instead.");
    }
    setBusy(false);
  }

  return (
    <label
      className={`mt-2.5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-muted px-3.5 py-[11px] text-center text-[13px] font-semibold ${busy ? "opacity-70" : ""}`}
    >
      <IconCam className="h-[17px] w-[17px] flex-none" />
      <span role="status">{state}</span>
      <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} onChange={(e) => scan(e.target.files?.[0])} />
    </label>
  );
}

/** Joins the page's lines into flowing text and fixes hyphenated line breaks. */
function tidy(raw: string) {
  return raw
    .replace(/-\n(?=[a-z])/g, "")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/[|_]{2,}/g, "")
    .trim()
    .slice(0, 2000);
}

/** Phone photos are huge; 1600px on the long side reads just as well and much faster. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const s = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * s);
  canvas.height = Math.round(bitmap.height * s);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/jpeg", 0.9));
}
