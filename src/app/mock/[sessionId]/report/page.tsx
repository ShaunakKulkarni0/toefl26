import { ReportView } from "@/ui/components/report_view";

interface MockReportPageProps {
  params: Promise<{ sessionId: string }>;
}

/** Mock Test Score Report page (`/mock/[sessionId]/report`). */
export default async function MockReportPage({ params }: MockReportPageProps) {
  const { sessionId } = await params;
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <ReportView sessionId={sessionId} />
    </main>
  );
}
