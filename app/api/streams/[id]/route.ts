import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";

type Context = { params: Promise<{ id: string }> };

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const stream = db.streams.get(id);
  if (!stream) {
    return errorResponse("STREAM_NOT_FOUND", `Stream '${id}' not found`, 404);
  }
  return NextResponse.json({ data: stream, links: { self: `/api/v1/streams/${id}` } });
}

export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  const stream = db.streams.get(id);
  if (!stream) {
    return errorResponse("STREAM_NOT_FOUND", `Stream '${id}' not found`, 404);
  }
  if (stream.status === "active" || stream.status === "paused") {
    return errorResponse(
      "STREAM_INACTIVE_STATE",
      "Cannot delete an active or paused stream. Stop it first.",
      409,
    );
  }
  db.streams.delete(id);
  return new NextResponse(null, { status: 204 });
}
