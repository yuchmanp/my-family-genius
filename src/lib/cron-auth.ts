import { NextResponse } from "next/server";
import crypto from "crypto";

export function verifyCronSecret(request: Request): NextResponse | null {
  return verifyBearerSecret(request, process.env.CRON_SECRET);
}

// Timing-safe `Authorization: Bearer <secret>` check. Returns a 401 response
// to send back, or null when the request is authorized.
export function verifyBearerSecret(request: Request, secret: string | undefined): NextResponse | null {
  // Fail closed if the secret isn't configured — without this, `expected`
  // below becomes the literal string "Bearer undefined", which a request
  // sending that exact header text would match and authenticate as.
  if (!secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;

  if (
    authHeader.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(authHeader), Buffer.from(expected))
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
}
