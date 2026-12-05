import { NextRequest, NextResponse } from "next/server";
import {
  authenticateCredentials,
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";
import { UserRole } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      username?: string;
      password?: string;
      role?: UserRole;
    };

    const username = typeof body.username === "string" ? body.username : "";
    const password = typeof body.password === "string" ? body.password : "";
    const expectedRole =
      body.role === "bendahara" || body.role === "warga" ? body.role : undefined;

    const user = authenticateCredentials(username, password, expectedRole);
    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: expectedRole
            ? `Username atau kata sandi ${expectedRole === "bendahara" ? "Bendahara" : "Warga"} tidak sesuai.`
            : "Username atau kata sandi tidak sesuai.",
        },
        { status: 401 }
      );
    }

    const token = await createSessionToken(user);
    const isHttps =
      request.url.startsWith("https://") ||
      request.headers.get("x-forwarded-proto") === "https";

    const response = NextResponse.json({
      success: true,
      user,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
    });

    return response;
  } catch {
    return NextResponse.json(
      { success: false, message: "Permintaan login tidak valid." },
      { status: 400 }
    );
  }
}
