import { NextResponse } from "next/server";
import { z } from "zod";
import { assembleAutoMock, buildMockPlan } from "@/core";
import { loadServerContent } from "@/server/content/content_service";
import { getRepository } from "@/server/db/db_repository";
import { handleApiError, jsonError, listAllItems, mapToRecord, requireConfigs } from "../_shared";

export const runtime = "nodejs";

const listQuerySchema = z.object({
  mode: z.enum(["mock", "practice"]).optional(),
});

const createSessionSchema = z.object({
  mode: z.enum(["mock", "practice"]),
  mockId: z.string().min(1).optional(),
  seed: z.number().int().optional(),
  pointer: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const parsed = listQuerySchema.parse({
      mode: url.searchParams.get("mode") ?? undefined,
    });
    const repo = getRepository();
    const sessions = repo.listSessions(parsed.mode);
    return NextResponse.json({ sessions });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = createSessionSchema.parse(await request.json());
    const repo = getRepository();
    const { index } = loadServerContent();
    const { blueprint } = requireConfigs(index);
    const settings = repo.getSettings();
    const readingWindowConfig = settings.interviewReadingWindow;

    if (body.mode === "mock") {
      if (!body.mockId) {
        return jsonError(400, "mockId is required when mode is 'mock'");
      }
      const mockSpec = index.mocksById.get(body.mockId);
      if (!mockSpec) {
        return jsonError(404, `Mock not found: ${body.mockId}`);
      }

      let fixedMock;
      let resolvedSeed: number | null = body.seed ?? null;
      let relaxedConstraints: string[] = [];

      if (mockSpec.kind === "auto") {
        const recentDays = mockSpec.constraints.avoid_recently_seen_days;
        const recentIds = new Set(repo.getRecentlySeenItemIds(recentDays));
        const assembled = assembleAutoMock(
          mockSpec,
          blueprint,
          listAllItems(index),
          recentIds,
          body.seed,
        );
        fixedMock = assembled.mock;
        resolvedSeed = assembled.seed;
        relaxedConstraints = [...assembled.relaxedConstraints];
      } else {
        fixedMock = mockSpec;
      }

      const plan = buildMockPlan(fixedMock, mapToRecord(index.itemsById), blueprint);

      const session = repo.createSession({
        mode: "mock",
        mockId: body.mockId,
        seed: resolvedSeed,
        blueprintSnapshotJson: JSON.stringify(blueprint),
        resolvedMockJson: JSON.stringify(plan),
        relaxedConstraintsJson: JSON.stringify(relaxedConstraints),
        currentPointerJson: body.pointer ? JSON.stringify(body.pointer) : null,
      });

      return NextResponse.json(
        { sessionId: session.id, session, plan, readingWindowConfig },
        { status: 201 },
      );
    }

    const session = repo.createSession({
      mode: "practice",
      mockId: body.mockId ?? null,
      seed: body.seed ?? null,
      blueprintSnapshotJson: JSON.stringify(blueprint),
      currentPointerJson: body.pointer ? JSON.stringify(body.pointer) : null,
    });

    return NextResponse.json(
      { sessionId: session.id, session, plan: null, readingWindowConfig },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
