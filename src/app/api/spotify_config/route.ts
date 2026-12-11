import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const clientId = (
    process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID ||
    process.env.SPOTIFY_CLIENT_ID ||
    ""
  ).trim();

  if (!clientId) {
    return NextResponse.json(
      { error: "Spotify Client ID is not configured on the server." },
      { status: 500 }
    );
  }

  return NextResponse.json({ clientId }, { status: 200 });
}
