const TOKEN_URL = "https://accounts.spotify.com/api/token";
const TRACK_URL = "https://api.spotify.com/v1/tracks/";

export async function lookupTrack(trackId, env, fetchImpl = fetch) {
  const id = env.SPOTIFY_LOOKUP_CLIENT_ID;
  const secret = env.SPOTIFY_LOOKUP_CLIENT_SECRET;
  if (!id || !secret) {
    throw new Error(
      "SPOTIFY_LOOKUP_CLIENT_ID and SPOTIFY_LOOKUP_CLIENT_SECRET are not set in this sandbox.",
    );
  }
  if (!/^[A-Za-z0-9]{22}$/.test(trackId)) {
    throw new Error("A Spotify track id is 22 letters and digits.");
  }
  const tokenResponse = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!tokenResponse.ok) {
    throw new Error(
      `Spotify refused the lookup app (${tokenResponse.status}).`,
    );
  }
  const { access_token: token } = await tokenResponse.json();
  const trackResponse = await fetchImpl(`${TRACK_URL}${trackId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!trackResponse.ok) {
    throw new Error(`Spotify track lookup failed (${trackResponse.status}).`);
  }
  const track = await trackResponse.json();
  return { id: track.id, lengthMs: track.duration_ms };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const track = await lookupTrack(process.argv[2] ?? "", process.env);
    console.log(JSON.stringify(track));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Lookup failed.");
    process.exit(1);
  }
}
