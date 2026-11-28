import { NextResponse } from "next/server";
import {
  buildRecommendations,
  computeConstructedTrends,
  computeDailyActivity28d,
  computeDifficultyHeatmap,
  computeTagStats,
  computeTaskTypeProgressSeries,
  computeTaskTypeStandings,
  computeTopWeaknesses,
} from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import {
  buildObjectiveAttemptRecords,
  computeReportForSession,
  getAggregatedErrorRows,
  getTargetPaceByType,
  handleApiError,
  safeJsonParse,
} from "../_shared";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  try {
    const repo = getRepository();
    const { index } = loadServerContent();
    const now = Date.now();
    const settings = repo.getSettings();
    const sessions = repo.listSessions();
    const responses = repo.listAllResponses();
    const grades = repo.listAllGrades();
    const dueReviewCount = repo.listDueReviewItems(now).length;

    const sessionLabels = new Map<string, string>();
    for (const sess of sessions) {
      if (sess.mode === "mock") {
        const mockMatch = sess.mockId?.match(/^mock-(\d+)$/i);
        if (mockMatch?.[1]) {
          sessionLabels.set(sess.id, `Mock ${Number.parseInt(mockMatch[1], 10)}`);
        } else if (sess.mockId?.startsWith("auto")) {
          sessionLabels.set(sess.id, "Auto Mock");
        } else {
          sessionLabels.set(sess.id, sess.mockId || "Mock");
        }
      } else {
        sessionLabels.set(sess.id, "Practice");
      }
    }

    const targetPaceByType = getTargetPaceByType(index);
    const objRecords = buildObjectiveAttemptRecords(responses, index, sessionLabels);
    const tagStats = computeTagStats(objRecords, targetPaceByType);
    const heatmap = computeDifficultyHeatmap(objRecords);

    const { constructedRecords, errorLog } = getAggregatedErrorRows(
      responses,
      grades,
      sessionLabels,
    );
    const constructedTrends = computeConstructedTrends(constructedRecords);
    const topWeaknesses = computeTopWeaknesses(errorLog, tagStats, now);
    const recommendations = buildRecommendations(tagStats, errorLog, constructedTrends);
    const taskStandings = computeTaskTypeStandings(objRecords, constructedTrends);
    const taskProgress = computeTaskTypeProgressSeries(objRecords, constructedRecords);

    const dailyActivity = computeDailyActivity28d(
      responses.map((r) => ({ timestampMs: r.createdAt, timeSpentMs: r.timeMs })),
      now,
      settings.dailyCapMin,
    );

    const completedMocks = sessions.filter((s) => s.mode === "mock" && s.status === "completed");
    const blueprint = index.configs.blueprint;
    const routerAvailMs = (blueprint?.reading.modules.router.time_limit_s ?? 1080) * 1000;
    const stage2AvailMs = (blueprint?.reading.modules.stage2.time_limit_s ?? 720) * 1000;
    const writingAvailMs =
      (blueprint?.writing.tasks.reduce((sum, t) => sum + t.time_limit_s, 0) ?? 1370) * 1000;
    const speakingAvailMs =
      (blueprint?.speaking.tasks.reduce((sum, t) => sum + t.questions * t.response_time_s, 0) ??
        180) * 1000;
    const perMockAvailMs = routerAvailMs + stage2AvailMs + writingAvailMs + speakingAvailMs;

    let totalMockUsedMs = 0;
    let totalMockAvailMs = 0;
    let totalUnanswered = 0;
    let routerUsedMs = 0;
    let stage2UsedMs = 0;

    const mockHistory = completedMocks
      .map((session) => {
        const sessResps = responses.filter((r) => r.sessionId === session.id);
        const sessRespIds = new Set(sessResps.map((r) => r.id));
        const sessGrades = grades.filter((g) => sessRespIds.has(g.responseId));
        const report = computeReportForSession(session, sessResps, sessGrades, index);
        if (!report) {
          return null;
        }
        const completedAt = session.endedAt ?? session.startedAt;
        const modTimings = safeJsonParse<Record<string, number>>(session.moduleTimingsJson, {});
        const rUsed = modTimings.readingRouterMs ?? report.reading?.timings.routerMs ?? 0;
        const s2Used = modTimings.readingStage2Ms ?? report.reading?.timings.stage2Ms ?? 0;
        const wUsed =
          (report.writing?.email?.timeSpentMs ?? 0) +
          (report.writing?.academicDiscussion?.timeSpentMs ?? 0) +
          (report.writing?.buildASentence.perItem.reduce((s, p) => s + p.timeSpentMs, 0) ?? 0);
        const spUsed =
          report.speaking?.interview.questionScores.reduce((s, q) => s + q.timeSpentMs, 0) ?? 0;

        routerUsedMs += rUsed;
        stage2UsedMs += s2Used;
        totalMockUsedMs += rUsed + s2Used + wUsed + spUsed;
        totalMockAvailMs += perMockAvailMs;
        totalUnanswered += sessResps.filter(
          (r) => r.answerJson === "null" || r.answerJson === '""',
        ).length;

        return {
          sessionId: session.id,
          mockId: session.mockId,
          label: session.mockId ?? session.id.slice(0, 8),
          startedAt: session.startedAt,
          endedAt: session.endedAt,
          completedAt,
          timestampMs: completedAt,
          readingPath: session.readingPath,
          overall: report.overall.band,
          reading: report.reading?.band ?? null,
          writing: report.writing?.band ?? null,
          speaking: report.speaking?.band ?? null,
          overallBand: report.overall.band,
          readingBand: report.reading?.band ?? null,
          writingBand: report.writing?.band ?? null,
          speakingBand: report.speaking?.band ?? null,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    const latestMock = mockHistory[0] ?? null;
    const latestBands = latestMock
      ? {
          overall: latestMock.overall,
          overallLabel:
            index.configs.scoring?.overall.label_when_partial ??
            "Estimated overall (partial; Listening not assessed)",
          isPartial: true,
          reading: latestMock.reading,
          writing: latestMock.writing,
          speaking: latestMock.speaking,
          completedAt: latestMock.completedAt,
        }
      : null;

    const mockCount = mockHistory.length;
    const timeManagement = {
      mockCount,
      totalUsedMs: totalMockUsedMs,
      totalAvailableMs: totalMockAvailMs,
      unansweredCount: totalUnanswered,
      modules:
        mockCount > 0
          ? [
              {
                label: "Reading Router",
                usedMs: Math.round(routerUsedMs / mockCount),
                availableMs: routerAvailMs,
                unansweredCount: 0,
              },
              {
                label: "Reading Stage 2",
                usedMs: Math.round(stage2UsedMs / mockCount),
                availableMs: stage2AvailMs,
                unansweredCount: 0,
              },
            ]
          : [],
    };

    const totalTimeMs = responses.reduce((acc, r) => acc + r.timeMs, 0);
    const summary = {
      totalSessions: sessions.length,
      completedMocks: mockHistory.length,
      totalResponses: responses.length,
      totalStudyMinutes: Math.round(totalTimeMs / 60_000),
      dueReviewCount,
      latestOverallBand: latestMock?.overallBand ?? null,
      latestMockAt: latestMock?.completedAt ?? null,
      daysUntilTest: settings.testDate
        ? Math.ceil((Date.parse(settings.testDate) - now) / (24 * 60 * 60 * 1000))
        : null,
    };

    return NextResponse.json({
      summary,
      settings,
      testDate: settings.testDate,
      dailyCapMin: settings.dailyCapMin,
      dueReviewCount,
      latestBands,
      mockHistory,
      tagStats,
      heatmap,
      difficultyHeatmap: heatmap,
      errorLog,
      topWeaknesses,
      constructedTrends,
      dailyActivity,
      activity28d: dailyActivity,
      timeManagement,
      recommendations,
      taskStandings,
      taskProgress,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
