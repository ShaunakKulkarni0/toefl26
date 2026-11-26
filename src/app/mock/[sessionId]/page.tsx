import { MockRunner } from "@/ui/components/mock_runner";

interface MockRunnerPageProps {
  params: Promise<{ sessionId: string }>;
}

/** Active Mock Test Runner page (`/mock/[sessionId]`). */
export default async function MockRunnerPage({ params }: MockRunnerPageProps) {
  const { sessionId } = await params;
  return <MockRunner sessionId={sessionId} />;
}
