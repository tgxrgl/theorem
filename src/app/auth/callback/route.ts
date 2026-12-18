import { NextResponse, type NextRequest } from "next/server";
import { userClient } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const failed = !code || (await (await userClient()).auth.exchangeCodeForSession(code)).error;
  return NextResponse.redirect(new URL(failed ? "/login?error=link" : "/", request.url));
}
