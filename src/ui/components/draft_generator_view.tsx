"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import type { TaskType } from "@/core";
import type { DraftItemEntry } from "@/server/content/content_generator";

const DRAFT_TASK_OPTIONS: ReadonlyArray<{ value: TaskType; label: string }> = [
  { value: "complete_the_words", label: "Complete the Words" },
  { value: "daily_life", label: "Read in Daily Life" },
  { value: "academic_passage", label: "Academic Passage" },
  { value: "build_a_sentence", label: "Build a Sentence" },
  { value: "write_email", label: "Write an Email" },
  { value: "academic_discussion", label: "Academic Discussion" },
  { value: "interview", label: "Take an Interview" },
];

/**
 * Interactive Draft Generator and Review workflow (`BUILD.md` §4.6) generating validated
 * unreviewed YAML items into `content/drafts/` with inline editing, approval, and rejection.
 */
export function DraftGeneratorView() {
  const [taskType, setTaskType] = useState<TaskType>("build_a_sentence");
  const [difficulty, setDifficulty] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [subject, setSubject] = useState("");
  const [drafts, setDrafts] = useState<DraftItemEntry[]>([]);
  const [yamlById, setYamlById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDrafts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/content/drafts", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Failed to fetch drafts (${res.status})`);
      }
      const data = (await res.json()) as { drafts?: DraftItemEntry[] };
      const list = data.drafts ?? [];
      setDrafts(list);
      setYamlById((prev) => {
        const next: Record<string, string> = {};
        for (const d of list) {
          next[d.id] = prev[d.id] ?? d.yaml;
        }
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load drafts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (generating) return;
    setGenerating(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/content/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskType,
          difficulty,
          subject: subject.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Generation failed (${res.status})`);
      }
      setSubject("");
      setStatusMsg(`Generated draft ${data.id ?? ""} in content/drafts/.`);
      await loadDrafts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate draft.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveEdit(id: string) {
    const yaml = yamlById[id];
    if (!yaml || busyId) return;
    setBusyId(id);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/content/drafts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ yaml }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Save failed (${res.status})`);
      }
      setStatusMsg(`Saved edits to ${id}.`);
      await loadDrafts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save draft YAML.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprove(id: string) {
    if (busyId) return;
    setBusyId(id);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/content/drafts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      });
      const data = (await res.json()) as { filePath?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Approve failed (${res.status})`);
      }
      setStatusMsg(`Approved ${id} -> ${data.filePath ?? "content/items/"}.`);
      await loadDrafts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not approve draft.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    if (busyId) return;
    setBusyId(id);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/content/drafts/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? `Delete failed (${res.status})`);
      }
      setStatusMsg(`Rejected and deleted draft ${id}.`);
      await loadDrafts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete draft.");
    } finally {
      setBusyId(null);
    }
  }

  const inputCls =
    "w-full rounded-[3px] border border-[var(--exam-panel-border)] " +
    "bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]";
  const btnCls =
    "inline-flex items-center gap-1.5 rounded-[3px] border " +
    "border-[var(--exam-panel-border)] bg-[var(--bg-surface)] px-3 py-1.5 " +
    "text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] " +
    "disabled:opacity-50";

  return (
    <section
      id="draft-generator"
      aria-labelledby="draft-generator-heading"
      className={[
        "space-y-4 rounded-[4px] border border-[var(--exam-panel-border)]",
        "bg-[var(--bg-surface)] p-5",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="draft-generator-heading" className="text-lg font-semibold">
            Draft Generator &amp; Review Queue
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Generate unreviewed practice drafts in <code>content/drafts/</code>, inspect or edit
            YAML, and approve items into <code>content/items/</code>.
          </p>
        </div>
        <button type="button" onClick={() => void loadDrafts()} className={btnCls}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      <form onSubmit={handleGenerate} className="grid gap-3 sm:grid-cols-4">
        <label className="space-y-1 text-xs">
          <span className="font-semibold">Task Type</span>
          <select
            value={taskType}
            onChange={(e) => setTaskType(e.target.value as TaskType)}
            className={inputCls}
          >
            {DRAFT_TASK_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-semibold">Difficulty (1–5)</span>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
            className={inputCls}
          >
            {[1, 2, 3, 4, 5].map((lvl) => (
              <option key={lvl} value={lvl}>
                Level {lvl}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-semibold">Subject (optional)</span>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. ocean_acoustics"
            className={inputCls}
          />
        </label>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={generating}
            className={[
              "inline-flex w-full items-center justify-center gap-1.5 rounded-[3px]",
              "bg-[#1F3A5F] px-3 py-1.5 text-xs font-semibold text-white",
              "hover:bg-[#172C49] disabled:opacity-50",
            ].join(" ")}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{generating ? "Generating..." : "Generate Draft"}</span>
          </button>
        </div>
      </form>

      {statusMsg && (
        <p role="status" className="text-xs font-semibold text-[#1E7B34]">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="text-xs font-semibold text-[#B3261E]">
          {errorMsg}
        </p>
      )}

      {loading ? (
        <p className="text-xs text-[var(--text-secondary)]">Checking content/drafts/...</p>
      ) : drafts.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">
          No unreviewed drafts in <code>content/drafts/</code>. Generate one above or paste LLM
          YAML output directly into that folder.
        </p>
      ) : (
        <div className="space-y-4">
          {drafts.map((draft) => {
            const busy = busyId === draft.id;
            return (
              <article
                key={draft.id}
                className={[
                  "space-y-2.5 rounded-[3px] border border-[var(--exam-panel-border)]",
                  "bg-[var(--bg-canvas)] p-4",
                ].join(" ")}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold">{draft.id}</span>
                    <span className="rounded-[2px] bg-[#FFF8E6] px-1.5 py-0.5 font-semibold text-[#92400E]">
                      Unreviewed Draft
                    </span>
                    {draft.taskType && (
                      <span className="text-[var(--text-secondary)]">
                        {draft.taskType} · d{draft.difficulty ?? "?"}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveEdit(draft.id)}
                      className={btnCls}
                    >
                      Save YAML
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApprove(draft.id)}
                      className={[
                        "inline-flex items-center gap-1 rounded-[3px] bg-[#1E7B34] px-3 py-1.5",
                        "text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50",
                      ].join(" ")}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Approve to Bank</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(draft.id)}
                      className={[
                        "inline-flex items-center gap-1 rounded-[3px] border border-[#B3261E]/40",
                        "px-2.5 py-1.5 text-xs font-semibold text-[#B3261E]",
                        "hover:bg-[#B3261E]/10 disabled:opacity-50",
                      ].join(" ")}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>

                {draft.issues.length > 0 && (
                  <ul className="space-y-1 text-xs text-[#B3261E]">
                    {draft.issues.map((iss, idx) => (
                      <li key={idx}>
                        [{iss.severity}] {iss.message}
                      </li>
                    ))}
                  </ul>
                )}

                <textarea
                  rows={8}
                  aria-label={`YAML source for draft ${draft.id}`}
                  value={yamlById[draft.id] ?? draft.yaml}
                  onChange={(e) =>
                    setYamlById((prev) => ({ ...prev, [draft.id]: e.target.value }))
                  }
                  className={[
                    "w-full rounded-[3px] border border-[var(--exam-panel-border)]",
                    "bg-[var(--bg-surface)] p-2.5 font-mono text-xs text-[var(--text-primary)]",
                  ].join(" ")}
                />
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
