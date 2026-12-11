import { getLocalStorageWithExpiry, setLocalStorageWithExpiry } from "./localStorageWithExpiry";
import { axiosSpotify } from "@/config/axiosConfig";
import getAccessToken from "./getAccessToken";
import { SpotifyArtist } from "@/types/spotify";

const getFollowedArtistIds = async (access_token: string): Promise<string[]> => {
  try {
    const response = await axiosSpotify.get("me/following", {
      headers: { Authorization: "Bearer " + access_token },
      params: { type: "artist", limit: 5 },
    });
    const items = (response.data?.artists?.items || []) as SpotifyArtist[];
    return items.map((artist) => artist.id).filter(Boolean).slice(0, 5);
  } catch (e) {
    console.error("Error fetching followed artists:", e);
    return [];
  }
};

const getRecentlyPlayedArtistIds = async (access_token: string): Promise<string[]> => {
  try {
    const response = await axiosSpotify.get("me/player/recently-played", {
      headers: { Authorization: "Bearer " + access_token },
      params: { limit: 20 },
    });
    const ids = new Set<string>();
    for (const item of response.data?.items || []) {
      const artistId = item?.track?.artists?.[0]?.id;
      if (artistId) ids.add(artistId);
      if (ids.size >= 5) break;
    }
    return Array.from(ids);
  } catch (e) {
    console.error("Error fetching recently played artists:", e);
    return [];
  }
};

const getUsersTopArtists = async (
  user_id: string,
  access_token?: string,
  time_range: string = "short_term",
  hasRetried: boolean = false
): Promise<SpotifyArtist[]> => {
  if (!user_id) {
    return [];
  }

  const cached = getLocalStorageWithExpiry<SpotifyArtist[]>(user_id + "_top_artists");
  if (cached !== null) {
    return cached;
  }

  if (!access_token) {
    return [];
  }

  try {
    const config = {
      headers: { Authorization: "Bearer " + access_token },
      params: { limit: 6, time_range },
    };

    const response = await axiosSpotify.get("me/top/artists", config);
    const items = (response.data?.items || []) as SpotifyArtist[];

    if (items.length === 0) {
      if (time_range === "short_term") {
        return getUsersTopArtists(user_id, access_token, "medium_term", hasRetried);
      } else if (time_range === "medium_term") {
        return getUsersTopArtists(user_id, access_token, "long_term", hasRetried);
      }
      return [];
    }

    setLocalStorageWithExpiry(user_id + "_top_artists", items, 24 * 60);
    return items;
  } catch (e: any) {
    if (!hasRetried && e?.response?.status === 401) {
      const refreshedToken = await getAccessToken(true);
      if (refreshedToken) {
        return getUsersTopArtists(user_id, refreshedToken, time_range, true);
      }
    }
    console.error("Error fetching top artists:", e);
    return [];
  }
};

const getUsersTopArtistsIds = async (user_id: string, access_token: string): Promise<string> => {
  if (!user_id || !access_token) {
    return "";
  }

  const cachedIds = getLocalStorageWithExpiry<string>(user_id + "_top_artists_ids");
  if (cachedIds) {
    return cachedIds;
  }

  const users_top_artists = await getUsersTopArtists(user_id, access_token);
  let seedIds = users_top_artists.slice(0, 5).map((artist) => artist.id).filter(Boolean);

  if (seedIds.length === 0) {
    seedIds = await getFollowedArtistIds(access_token);
  }

  if (seedIds.length === 0) {
    seedIds = await getRecentlyPlayedArtistIds(access_token);
  }

  const users_top_artists_ids = seedIds.join(",");
  if (users_top_artists_ids) {
    setLocalStorageWithExpiry(user_id + "_top_artists_ids", users_top_artists_ids, 24 * 60);
  }
  return users_top_artists_ids;
};

export {
  getUsersTopArtists,
  getUsersTopArtistsIds
}
