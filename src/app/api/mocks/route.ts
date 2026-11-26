import { NextResponse } from "next/server";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import { computeReportForSession, handleApiError } from "../_shared";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  try {
    const repo = getRepository();
    const { index } = loadServerContent();
    const completedMockSessions = repo
      .listSessions("mock")
      .filter((s) => s.status === "completed");

    const mocks = Array.from(index.mocksById.values()).map((mock) => {
      const latest = completedMockSessions.find((s) => s.mockId === mock.id) ?? null;
      let lastBands: {
        overall: number | null;
        reading: number | null;
        writing: number | null;
        speaking: number | null;
      } | null = null;
      if (latest) {
        const responses = repo.listResponsesBySession(latest.id);
        const grades = repo.listGradesBySession(latest.id);
        const report = computeReportForSession(latest, responses, grades, index);
        if (report) {
          lastBands = {
            overall: report.overall.band,
            reading: report.reading?.band ?? null,
            writing: report.writing?.band ?? null,
            speaking: report.speaking?.band ?? null,
          };
        }
      }
      return {
        ...mock,
        lastAttemptAt: latest ? (latest.endedAt ?? latest.startedAt) : null,
        lastBands,
      };
    });

    return NextResponse.json({ mocks });
  } catch (err) {
    return handleApiError(err);
  }
}
