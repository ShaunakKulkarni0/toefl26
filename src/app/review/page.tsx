import { ReviewQueueView } from "@/ui/components/review_queue_view";

/** Spaced Review Queue page (`/review`). */
export default function ReviewPage() {
  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] px-4 py-8">
      <ReviewQueueView />
    </main>
  );
}
