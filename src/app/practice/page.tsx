"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Item, TaskType } from "@/core";
import { PracticeRunner } from "@/ui/components/practice_runner";
import { PracticeSetup, type PracticeConfig } from "@/ui/components/practice_setup";

interface PracticeBootstrapPayload {
  items?: Item[];
  strategies?: Partial<Record<TaskType, string>>;
  readingWindowConfig?: {
    min_s: number;
    max_s: number;
    words_per_second: number;
  };
  recentlySeenIds?: string[];
  weakTags?: string[];
  sessionId?: string;
}

const DEFAULT_READING_WINDOW = {
  min_s: 10,
  max_s: 25,
  words_per_second: 3.5,
};

function PracticePageInner() {
  const searchParams = useSearchParams();
  const [items, setItems] = useState<Item[]>([]);
  const [strategies, setStrategies] = useState<Partial<Record<TaskType, string>>>({});
  const [readingWindowConfig, setReadingWindowConfig] = useState(DEFAULT_READING_WINDOW);
  const [recentlySeenIds, setRecentlySeenIds] = useState<string[]>([]);
  const [weakTags, setWeakTags] = useState<string[]>([]);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeRun, setActiveRun] = useState<{
    items: Item[];
    config: PracticeConfig;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch("/api/practice/items");
        if (!res.ok) {
          throw new Error(`Failed to load practice items (${res.status})`);
        }
        const data = (await res.json()) as PracticeBootstrapPayload | Item[];
        if (cancelled) return;
        if (Array.isArray(data)) {
          setItems(data);
        } else {
          setItems(data.items ?? []);
          if (data.strategies) setStrategies(data.strategies);
          if (data.readingWindowConfig) setReadingWindowConfig(data.readingWindowConfig);
          if (data.recentlySeenIds) setRecentlySeenIds(data.recentlySeenIds);
          if (data.weakTags) setWeakTags(data.weakTags);
          if (data.sessionId) setSessionId(data.sessionId);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Could not load items.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const initialQuery = {
    type: searchParams.get("type") ?? undefined,
    difficulty: searchParams.get("difficulty") ?? undefined,
    tag: searchParams.get("tag") ?? undefined,
    count: searchParams.get("count") ?? undefined,
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10">
        <p role="status" className="text-sm text-[var(--text-secondary)]">
          Loading practice item bank...
        </p>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10">
        <p role="alert" className="text-sm font-medium text-red-700">
          {loadError}
        </p>
      </main>
    );
  }

  if (activeRun) {
    return (
      <PracticeRunner
        initialItems={activeRun.items}
        allItems={items}
        config={activeRun.config}
        strategyMarkdown={strategies}
        readingWindowConfig={readingWindowConfig}
        sessionId={sessionId}
        onExit={() => setActiveRun(null)}
      />
    );
  }

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] px-4 py-8">
      <PracticeSetup
        allItems={items}
        recentlySeenIds={recentlySeenIds}
        weakTags={weakTags}
        initialQuery={initialQuery}
        onStartPractice={(selectedItems, config) => setActiveRun({ items: selectedItems, config })}
      />
    </main>
  );
}

/**
 * Practice Mode route (`/practice`) supporting query-param prefill
 * (`?type=...&difficulty=...&tag=...&count=...`), setup, and runner execution.
 */
export default function PracticePage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-4xl px-4 py-10">
          <p role="status" className="text-sm text-[var(--text-secondary)]">
            Loading practice mode...
          </p>
        </main>
      }
    >
      <PracticePageInner />
    </Suspense>
  );
}
