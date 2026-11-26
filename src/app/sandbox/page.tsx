import { TASK_TYPES, type Item, type TaskType } from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { SandboxViewer } from "@/ui/components/sandbox_viewer";

export const dynamic = "force-dynamic";

/** Server page loading the YAML bank and strategy guides into the M2 Task Sandbox. */
export default function SandboxPage() {
  const { index, strategies } = loadServerContent();

  const itemsByType = {} as Record<TaskType, Item[]>;
  for (const type of TASK_TYPES) {
    itemsByType[type] = [...(index.itemsByType.get(type) ?? [])];
  }

  const readingWindowConfig = index.configs.blueprint?.speaking.tasks[0]?.reading_window ?? {
    min_s: 4,
    max_s: 10,
    words_per_second: 3,
  };

  return (
    <SandboxViewer
      itemsByType={itemsByType}
      strategies={strategies}
      readingWindowConfig={readingWindowConfig}
    />
  );
}
