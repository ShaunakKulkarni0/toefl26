import { NextResponse } from "next/server";
import { getRepository } from "@/server/db/db_repository";
import { handleApiError } from "../../_shared";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  try {
    const repo = getRepository();
    const payload = repo.exportAllData();
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": 'attachment; filename="toefl26-export.json"',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
