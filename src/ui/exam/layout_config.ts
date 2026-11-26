/** Keyboard shortcut descriptor rendered inside HelpModal (`UI-UX.md` §9.1). */
export interface ExamShortcutSpec {
  key: string;
  action: string;
}

/** Centralized `[verify]` layout and interaction configuration (`UI-UX.md` §0.1, §12.11). */
export interface ExamLayoutConfig {
  appLabel: string;
  headerBg: string;
  headerFg: string;
  subbarBg: string;
  headerHeightPx: number;
  subbarHeightPx: number;
  fontStack: string;
  ctwGapStyle: "boxes" | "underscores";
  showReviewButtonInReading: boolean;
  showOptionLetters: boolean;
  allowBackInBas: boolean;
  autoShowTimerAtFiveMin: boolean;
  timeUpAutoContinueSec: number;
  timerFormat: "HH:MM:SS";
  readingSplit: "55/45";
  dailyLifeSplit: "50/50";
  emailSplit: "45/55";
  discussionSplit: "50/50";
  interviewResponseLabel: string;
  interviewBeepHz: number;
  interviewBeepMs: number;
  shortcuts: readonly ExamShortcutSpec[];
}

/** Default 2026 TOEFL iBT delivery layout config per `UI-UX.md`. */
export const EXAM_LAYOUT_CONFIG: ExamLayoutConfig = {
  appLabel: "TOEFL26 Trainer",
  headerBg: "#1F3A5F",
  headerFg: "#FFFFFF",
  subbarBg: "#E9EDF2",
  headerHeightPx: 48,
  subbarHeightPx: 36,
  fontStack: '"Segoe UI", Arial, "Helvetica Neue", Helvetica, sans-serif',
  ctwGapStyle: "boxes",
  showReviewButtonInReading: true,
  showOptionLetters: false,
  allowBackInBas: true,
  autoShowTimerAtFiveMin: true,
  timeUpAutoContinueSec: 10,
  timerFormat: "HH:MM:SS",
  readingSplit: "55/45",
  dailyLifeSplit: "50/50",
  emailSplit: "45/55",
  discussionSplit: "50/50",
  interviewResponseLabel: "Response Time",
  interviewBeepHz: 440,
  interviewBeepMs: 150,
  shortcuts: [
    { key: "Alt+N", action: "Next (works everywhere, including editors)" },
    { key: "Alt+B", action: "Back" },
    { key: "Alt+H", action: "Help" },
    { key: "Alt+T", action: "Hide/Show Time" },
    { key: "1–4", action: "Select option 1–4 (multiple choice)" },
    { key: "↑ ↓", action: "Move selection between options" },
    { key: "Tab / Shift+Tab", action: "CtW: next/previous gap; elsewhere: normal focus order" },
    { key: "Enter / Space", action: "BaS: place focused tile or remove placed tile" },
    { key: "← →", action: "BaS: move between tiles/slots; CtW: move between boxes" },
    { key: "Esc", action: "Close a modal (except the time-up modal)" },
  ],
};
