export const SPOTIFY_SCOPES = [
  "user-modify-playback-state",
  "ugc-image-upload",
  "user-follow-read",
  "playlist-modify-private",
  "playlist-modify-public",
  "user-read-playback-state",
  "user-read-currently-playing",
  "user-read-recently-played",
  "user-top-read",
] as const;

export const SPOTIFY_REQUEST_SCOPE = SPOTIFY_SCOPES.join(" ");

export const SPOTIFY_SCOPE_COOKIE = "spotify_scope";

export const parseScopes = (scopeString?: string | null): Set<string> => {
  if (!scopeString) return new Set();
  return new Set(
    scopeString
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  );
};

export const hasAllRequiredScopes = (scopeString?: string | null): boolean => {
  const granted = parseScopes(scopeString);
  return SPOTIFY_SCOPES.every((scope) => granted.has(scope));
};

export const isSecureCookieEnabled = (): boolean => {
  const val = (process.env.NEXT_PUBLIC_SECURE_COOKIE || "").trim().toLowerCase();
  return Boolean(val && val !== "false" && val !== "0" && val !== "undefined");
};
