import { NextResponse } from "next/server";
import { db, encodeCursor, decodeCursor, idempotencyToken } from "@/app/lib/db";

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const cursor = searchParams.get("cursor");
  const status = searchParams.get("status");
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "20", 10), 100);

  let streams = Array.from(db.streams.values()).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );

  if (status) streams = streams.filter((s) => s.status === status);

  if (cursor) {
    const cursorId = decodeCursor(cursor);
    const idx = streams.findIndex((s) => s.id === cursorId);
    if (idx >= 0) streams = streams.slice(idx + 1);
  }

  const page = streams.slice(0, limit);
  const hasNext = streams.length > limit;
  const nextCursor =
    hasNext && page.length > 0 ? encodeCursor(page[page.length - 1].id) : null;

  return NextResponse.json({
    data: page,
    meta: { hasNext, nextCursor, total: db.streams.size },
    links: { self: `/api/v1/streams?limit=${limit}` },
  });
}

export async function POST(request: Request) {
  const idempotencyKey = request.headers.get("Idempotency-Key");
  const token = idempotencyKey
    ? idempotencyToken("streams.create", idempotencyKey)
    : null;

  if (token && db.idempotency.has(token)) {
    return NextResponse.json(db.idempotency.get(token), { status: 201 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return errorResponse("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  const { recipient, rate, schedule } = body as {
    recipient?: string;
    rate?: string;
    schedule?: string;
  };

  if (!recipient || !rate || !schedule) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Missing required fields: recipient, rate, schedule",
      422,
    );
  }

  const id = `stream-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const newStream = {
    id,
    recipient: String(recipient),
    rate: String(rate),
    schedule: String(schedule),
    status: "draft" as const,
    nextAction: "start" as const,
    createdAt: now,
    updatedAt: now,
  };

  db.streams.set(id, newStream);

  const payload = { data: newStream, links: { self: `/api/v1/streams/${id}` } };
  if (token) db.idempotency.set(token, payload);

  return NextResponse.json(payload, { status: 201 });
}
