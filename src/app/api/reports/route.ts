import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getRepository } from "@/server/db/db_repository";
import { handleApiError } from "../_shared";

export const runtime = "nodejs";

const reportSchema = z.object({
  itemId: z.string().min(1).max(200),
  note: z.string().min(1).max(5000),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = reportSchema.parse(await request.json());
    const repo = getRepository();
    const report = repo.createItemReport(body.itemId, body.note);

    const safeItemId = body.itemId.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const ts = Date.now();
    const reportsDir = path.resolve(process.cwd(), "content/reports");
    mkdirSync(reportsDir, { recursive: true });
    const fileName = `${safeItemId}-${ts}.md`;
    const filePath = path.resolve(reportsDir, fileName);

    const mdContent = [
      `# Item Report: ${body.itemId}`,
      "",
      `- **Report ID:** ${report.id}`,
      `- **Created At:** ${new Date(report.createdAt).toISOString()}`,
      "",
      "## Note",
      "",
      body.note,
      "",
    ].join("\n");

    writeFileSync(filePath, mdContent, "utf8");

    return NextResponse.json(
      {
        report,
        filePath: path.posix.join("content/reports", fileName),
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
