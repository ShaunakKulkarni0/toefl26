import { NextResponse } from "next/server";
import { z } from "zod";
import {
  approveDraftItem,
  deleteDraftItem,
  updateDraftYaml,
} from "@/server/content/content_generator";
import { handleApiError, jsonError } from "../../../_shared";

export const runtime = "nodejs";

const patchDraftSchema = z.union([
  z.object({ action: z.literal("approve") }),
  z.object({ yaml: z.string().min(1) }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = patchDraftSchema.parse(await request.json());

    if ("action" in body && body.action === "approve") {
      const approved = approveDraftItem(id);
      return NextResponse.json({ status: "approved", ...approved });
    }

    if ("yaml" in body) {
      const updated = updateDraftYaml(id, body.yaml);
      return NextResponse.json({ status: "updated", ...updated });
    }

    return jsonError(400, "Unsupported draft update payload.");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not update draft.";
    if (message.startsWith("Invalid draft ID") || message.includes("validation")) {
      return jsonError(400, message);
    }
    if (message.startsWith("Draft not found")) {
      return jsonError(404, message);
    }
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const deleted = deleteDraftItem(id);
    if (!deleted) {
      return jsonError(404, `Draft not found: ${id}`);
    }
    return NextResponse.json({ status: "deleted", id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not delete draft.";
    if (message.startsWith("Invalid draft ID")) {
      return jsonError(400, message);
    }
    return handleApiError(err);
  }
}
