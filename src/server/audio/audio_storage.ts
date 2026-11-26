import fs from "node:fs";
import path from "node:path";

function resolveAudioExtension(mime: string): string {
  const normalized = mime.toLowerCase();
  if (normalized.includes("webm")) {
    return ".webm";
  }
  if (normalized.includes("ogg")) {
    return ".ogg";
  }
  if (normalized.includes("mp4")) {
    return ".mp4";
  }
  return ".bin";
}

function sanitizeSegment(segment: string, label: string): string {
  const cleaned = segment.replace(/[^a-zA-Z0-9_.-]/g, "_");
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error(`Invalid ${label}: ${segment}`);
  }
  return cleaned;
}

/** Saves a recorded audio buffer under `<dataDir>/audio/<sessionId>/<questionKey>.<ext>`. */
export function saveAudioBlob(
  dataDir: string,
  sessionId: string,
  questionKey: string,
  buffer: Buffer,
  mime: string,
): string {
  const safeSession = sanitizeSegment(sessionId, "sessionId");
  const safeQuestion = sanitizeSegment(questionKey, "questionKey");
  const ext = resolveAudioExtension(mime);
  const fileName = `${safeQuestion}${ext}`;

  const audioRoot = path.resolve(dataDir, "audio");
  const sessionDir = path.resolve(audioRoot, safeSession);
  const targetPath = path.resolve(sessionDir, fileName);

  if (!targetPath.startsWith(audioRoot + path.sep)) {
    throw new Error("Resolved audio path escapes audio storage root.");
  }

  fs.mkdirSync(sessionDir, { recursive: true });
  fs.writeFileSync(targetPath, buffer);
  return path.posix.join("audio", safeSession, fileName);
}

/** Reads an audio file safely from `<dataDir>/audio/`, returning `null` if invalid/missing. */
export function readAudioFile(dataDir: string, relPath: string): Buffer | null {
  const audioRoot = path.resolve(dataDir, "audio");
  const targetPath = path.resolve(dataDir, relPath);
  if (!targetPath.startsWith(audioRoot + path.sep)) {
    return null;
  }
  try {
    const stat = fs.statSync(targetPath);
    if (!stat.isFile()) {
      return null;
    }
    return fs.readFileSync(targetPath);
  } catch {
    return null;
  }
}

/** Deletes all persisted audio files under `<dataDir>/audio/`. */
export function clearAllAudio(dataDir: string): void {
  const audioRoot = path.resolve(dataDir, "audio");
  fs.rmSync(audioRoot, { recursive: true, force: true });
}
