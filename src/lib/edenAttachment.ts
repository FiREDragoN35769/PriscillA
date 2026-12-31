import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import JSZip from "jszip";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

export type EdenAttachmentKind = "photo" | "video" | "document";
export function attachmentKind(file: File): EdenAttachmentKind {
  const name = file.name.toLowerCase();
  if (file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|bmp)$/.test(name)) return "photo";
  if (file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v|3gp)$/.test(name)) return "video";
  return "document";
}

export interface NativeVision {
  visionAvailable?: () => boolean;
  prepareVision?: () => string;
  describeImage?: (base64: string, question: string) => string;
}

async function frameAsBase64(file: File, video: boolean): Promise<string> {
  if (file.size > 120_000_000) throw new Error("File is too large for phone preview; choose one under 120 MB.");
  const url = URL.createObjectURL(file);
  try {
    const element = document.createElement(video ? "video" : "img");
    let source: HTMLVideoElement | HTMLImageElement;
    if (video) {
      const movie = element as HTMLVideoElement;
      movie.preload = "metadata";
      movie.muted = true;
      movie.playsInline = true;
      source = movie;
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("Video preview timed out")), 15000);
        movie.onloadeddata = () => {
          const target = Math.min(1, Math.max(0, movie.duration - 0.1));
          if (target <= 0) { clearTimeout(timer); resolve(); return; }
          movie.onseeked = () => { clearTimeout(timer); resolve(); };
          movie.currentTime = target;
        };
        movie.onerror = () => { clearTimeout(timer); reject(new Error("Cannot read a frame from this video")); };
        movie.src = url;
      });
    } else {
      const img = element as HTMLImageElement;
      source = img;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Cannot display this photo"));
        img.src = url;
      });
    }
    const width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
    const height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
    if (!width || !height) throw new Error("Image dimensions are unavailable.");
    const scale = Math.min(1, 1024 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(width * scale));
    canvas.height = Math.max(1, Math.floor(height * scale));
    canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.72).split(",")[1] || "";
  } finally { URL.revokeObjectURL(url); }
}

async function readDocument(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (file.size > 20_000_000) throw new Error("Document exceeds the 20 MB processing limit.");
  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      const pdf = await task.promise;
      const pages: string[] = [];
      for (let i = 1; i <= Math.min(pdf.numPages, 12); i++) {
        const page = await pdf.getPage(i);
        const text = await page.getTextContent();
        pages.push(text.items.map(item => "str" in item ? String(item.str) : "").join(" "));
        if (pages.join("\n").length > 25000) break;
      }
      const content = pages.join("\n").slice(0, 25000).trim();
      if (!content) throw new Error("This PDF has no extractable text; scanned pages need an installed vision model.");
      return content;
    } finally { await task.destroy(); }
  }
  if (name.endsWith(".docx")) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const doc = zip.file("word/document.xml");
    if (!doc) throw new Error("This DOCX is missing its main document.");
    const xml = new DOMParser().parseFromString(await doc.async("string"), "application/xml");
    const paragraphs = Array.from(xml.getElementsByTagNameNS("*", "p"));
    const content = paragraphs.map(p => p.textContent || "").join("\n").slice(0, 25000).trim();
    if (!content) throw new Error("This DOCX contains no extractable text.");
    return content;
  }
  if (/\.(txt|md|csv|json|log|xml|html?|js|jsx|ts|tsx|py|java|kt|css|yml|yaml|ini|rtf)$/i.test(name) || file.type.startsWith("text/")) {
    return (await file.text()).slice(0, 25000);
  }
  throw new Error("This file type is attached, but offline text extraction currently supports PDF, DOCX, and text documents.");
}

export async function describeEdenAttachment(file: File, prompt: string, vision?: NativeVision): Promise<string> {
  const type = attachmentKind(file);
  if (type === "document") {
    const text = await readDocument(file);
    return "[Attached document " + file.name + "]:\n" + text;
  }
  if (!vision?.describeImage) throw new Error("The native vision module isn't installed, so PriscillA cannot view the " + type + " yet.");
  if (!vision.visionAvailable?.()) {
    const status = vision.prepareVision?.() || "Vision model not ready.";
    if (!vision.visionAvailable?.()) throw new Error("PriscillA needs her local vision model before viewing this " + type + ": " + status);
  }
  const frame = await frameAsBase64(file, type === "video");
  const question = type === "video"
    ? "Describe this one extracted frame of a user-shared video. Do not claim you saw the rest of the video. " + prompt
    : "Describe only the visible contents of the user's attached photo. " + prompt;
  const observation = vision.describeImage(frame, question);
  return type === "video"
    ? "[Attached video " + file.name + ", preview frame only]: " + observation
    : "[Attached photo " + file.name + "]: " + observation;
}
