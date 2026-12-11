"use client";

import { useRouter } from "next/navigation";
import { axiosSpotify, axiosConfig } from "@/config/axiosConfig";
import { useEffect, useState, FC } from "react";
import Cookies from "js-cookie";
import Navbar from "@/components/Navbar";
import Genres from "@/components/Genres";
import Weather from "@/app/weather/Weather";
import Recommendations from "@/components/Recommendations";
import UsersTopArtists from "@/app/users-top-artists/UsersTopArtists";
import getAudioFeatures from "@/utils/audioFeatures";
import getAccessToken from "@/utils/getAccessToken";
import { getUsersTopArtistsIds } from "@/utils/usersTopArtists";
import Alert from "@/components/Alert";
import manageAlerts from "@/utils/manageAlerts";
import { themeChange } from "theme-change";
import LoadingScreen from "@/components/LoadingScreen";
import SideNav from "@/components/SideNav";
import { WeatherStatus } from "@/types/weather";
import { AudioFeatures, CustomAudioFeatures, PlaylistSettings, RecommendationPriority, SpotifyTrack } from "@/types/spotify";
import CustomRecommendations from "@/components/CustomRecommendations";
import MoodActivityRecommendations from "@/components/MoodActivityRecommendations";
import { SPOTIFY_SCOPE_COOKIE, hasAllRequiredScopes } from "@/utils/spotifyScopes";

interface User {
  id: string;
  display_name: string;
  images: Array<{ url: string }>;
}

const MAX_SPOTIFY_COVER_BASE64_BYTES = 250 * 1024;
const COVER_DIMENSION_STEPS = [640, 480, 360, 300];
const COVER_QUALITY_STEPS = [0.85, 0.72, 0.58, 0.44, 0.3];

const coverFileToJpegBase64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const image = new window.Image();
  const objectUrl = URL.createObjectURL(file);
  image.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(objectUrl);
        return reject(new Error("Could not initialize image processor"));
      }

      for (const maxDim of COVER_DIMENSION_STEPS) {
        const scale = Math.min(1, maxDim / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

        for (const quality of COVER_QUALITY_STEPS) {
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          const base64 = dataUrl.split(",")[1] || "";
          if (base64 && base64.length <= MAX_SPOTIFY_COVER_BASE64_BYTES) {
            URL.revokeObjectURL(objectUrl);
            return resolve(base64);
          }
        }
      }

      URL.revokeObjectURL(objectUrl);
      reject(new Error("Cover image exceeds Spotify's 256 KB limit even after compression"));
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      reject(err instanceof Error ? err : new Error("Could not process cover image"));
    }
  };
  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    reject(new Error("Could not read cover image"));
  };
  image.src = objectUrl;
});

const uploadPlaylistCover = async (playlistId: string, imageData: string, accessToken: string): Promise<void> => {
  const sendUpload = (token: string) =>
    fetch(`https://api.spotify.com/v1/playlists/${playlistId}/images`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "image/jpeg",
      },
      body: imageData,
    });

  let res = await sendUpload(accessToken);
  if (res.status === 401) {
    const refreshedToken = await getAccessToken(true);
    if (refreshedToken) {
      res = await sendUpload(refreshedToken);
    }
  }

  if (!res.ok) {
    let reason = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) reason = errBody.error.message;
    } catch {
      // Ignore non-JSON error body
    }
    const error = new Error(reason) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
};

const Home: FC = () => {
  const [error, setError] = useState<string>("");
  const [success, setSuccess] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState(false);
  const [isRecommendations, setIsRecommendations] = useState(false);
  const [selectedGenres, setSelectedGenres] = useState<Set<string>>(new Set());
  const [weatherStatus, setWeatherStatus] = useState<WeatherStatus | null>(null);
  const [recommendations, setRecommendations] = useState<SpotifyTrack[]>([]);
  const [excludedTrackIds, setExcludedTrackIds] = useState<Set<string>>(new Set());
  const [priority, setPriority] = useState<RecommendationPriority>("Balanced");
  const [trackCount, setTrackCount] = useState(20);
  const [playlistSettings, setPlaylistSettings] = useState<PlaylistSettings>({
    name: "Weatherify Playlist",
    description: "Created with ♡ by Weatherify, Hope you enjoy it!",
    isPublic: false,
  });
  const [selectedTab, setSelectedTab] = useState("weather x time");
  const [user, setUser] = useState<Partial<User>>({});
  const [isHamburger, setIsHamburger] = useState(true);
  const [theme, setTheme] = useState("synthwave");
  const [recommendationContext, setRecommendationContext] = useState<{ features: AudioFeatures; discoverNewMusic: boolean } | null>(null);

  const router = useRouter();
  const user_id = Cookies.get("user_id");

  useEffect(() => {
    if (!Cookies.get("refresh_token")) {
      router.push("/signin");
      return;
    }
    if (!hasAllRequiredScopes(Cookies.get(SPOTIFY_SCOPE_COOKIE))) {
      router.push("/signin?reauth=1");
      return;
    }
    themeChange(false);
  }, [router]);

  useEffect(() => {
    if (!user.id) {
      getUserProfileData();
    }
    const currentTheme = localStorage.getItem("theme");
    if (currentTheme) {
      setTheme(currentTheme);
    }
  }, []);

  const getUserProfileData = async () => {
    try {
      const u_id = Cookies.get("user_id");
      if (!u_id) return;
      
      const cachedUser = localStorage.getItem(u_id);
      if (cachedUser) {
        setUser(JSON.parse(cachedUser));
        return;
      }
      const response = await axiosConfig.get(`mongodb/user?id=${u_id}`);
      setUser(response.data.user);
      localStorage.setItem(u_id, JSON.stringify(response.data.user));
    } catch (err) {
      console.error("Error fetching user profile:", err);
    }
  };

  const fetchRecommendations = async (append = false, customFeatures?: AudioFeatures, discoverNewMusic = false, requestedTrackCount = trackCount, additionalTrackCount = 0, preservePlaylistSettings = false) => {
    if (isProcessing || !user_id || (!weatherStatus && !customFeatures)) return;
    setIsProcessing(true);
    try {
      let access_token = await getAccessToken();
      if (!access_token) return;
      const audio_features = customFeatures || await getAudioFeatures(
        weatherStatus?.time_period || "Midday",
        weatherStatus?.main || "Clear Sky",
        priority
      );

      const params: any = {
        limit: append ? Math.min(100, Math.max(1, additionalTrackCount)) : requestedTrackCount,
        target_valence: audio_features.valence,
        target_energy: audio_features.energy,
        target_tempo: audio_features.tempo,
        target_instrumentalness: audio_features.instrumentalness,
        target_danceability: audio_features.danceability,
        target_acousticness: audio_features.acousticness,
        target_mode: audio_features.mode,
        target_liveness: audio_features.liveness,
        target_loudness: audio_features.loudness,
        target_speechiness: audio_features.speechiness,
        target_popularity: audio_features.popularity,
        target_duration_ms: audio_features.duration_ms,
        target_time_signature: audio_features.time_signature,
        max_duration_ms: 8 * 60 * 1000,
      };

      if (audio_features.key !== undefined && audio_features.key >= 0) {
        params.target_key = audio_features.key;
      }

      if (selectedGenres.size > 0) {
        params.seed_genres = Array.from(selectedGenres).slice(0, 5).join(",");
      } else if (discoverNewMusic) {
        params.seed_genres = "pop,indie,dance";
      } else {
        const topArtists = await getUsersTopArtistsIds(user_id, access_token);
        if (topArtists && topArtists.trim().length > 0) {
          params.seed_artists = topArtists.split(",").slice(0, 5).join(",");
        } else {
          // Weather-appropriate fallback seed genres if user has no top/followed/recent artists or selected genres
          const w = (weatherStatus?.main || "").toLowerCase();
          if (w.includes("rain") || w.includes("drizzle")) {
            params.seed_genres = "chill,acoustic,indie";
          } else if (w.includes("snow") || w.includes("mist") || w.includes("fog")) {
            params.seed_genres = "ambient,acoustic,piano";
          } else if (w.includes("thunder")) {
            params.seed_genres = "rock,electronic,metal";
          } else {
            params.seed_genres = "pop,indie,dance";
          }
        }
      }

      let response;
      try {
        response = await axiosSpotify.get("recommendations", {
          headers: { Authorization: "Bearer " + access_token },
          params,
        });
      } catch (reqErr: any) {
        if (reqErr?.response?.status === 401) {
          const refreshed = await getAccessToken(true);
          if (!refreshed) throw reqErr;
          access_token = refreshed;
          response = await axiosSpotify.get("recommendations", {
            headers: { Authorization: "Bearer " + access_token },
            params,
          });
        } else {
          throw reqErr;
        }
      }
      const currentIds = new Set(recommendations.map((track) => track.id));
      const newTracks = (response.data.tracks || []).filter(
        (track: SpotifyTrack) => !append || (!currentIds.has(track.id) && !excludedTrackIds.has(track.id))
      ).slice(0, append ? additionalTrackCount : undefined);
      setRecommendations((current) => append ? [...current, ...newTracks] : newTracks);
      setIsRecommendations(true);
      if (!append) setRecommendationContext({ features: audio_features, discoverNewMusic });
      
      if (!append && !preservePlaylistSettings) setPlaylistSettings({
        name: customFeatures ? "My Custom Weatherify Playlist" : `${weatherStatus?.main} x ${weatherStatus?.time_period}`,
        description: `Created with 🤍 by Weatherify, Hope you enjoy it! // ${new Date().toLocaleDateString()}`,
        isPublic: false,
      });
    } catch (err) {
      console.error("Error fetching recommendations:", err);
      manageAlerts(setError, "Failed to get recommendations. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const createPlaylist = async (settings: PlaylistSettings): Promise<boolean> => {
    if (!user_id || isCreatingPlaylist) return false;
    setIsCreatingPlaylist(true);
    try {
      let access_token = await getAccessToken();
      if (!access_token) return false;

      const uris = recommendations.map((track) => track.uri);
      const runWithRefresh = async <T,>(requestFn: (token: string) => Promise<T>): Promise<T> => {
        try {
          return await requestFn(access_token as string);
        } catch (err: any) {
          if (err?.response?.status === 401) {
            const refreshed = await getAccessToken(true);
            if (refreshed) {
              access_token = refreshed;
              return await requestFn(refreshed);
            }
          }
          throw err;
        }
      };

      const playlistPayload = {
        name: settings.name,
        description: settings.description,
        public: settings.isPublic,
      };

      // Use modern POST me/playlists with fallback to legacy users/{user_id}/playlists
      let response;
      try {
        response = await runWithRefresh((token) =>
          axiosSpotify.post("me/playlists", playlistPayload, {
            headers: { Authorization: "Bearer " + token },
          })
        );
      } catch (createErr: any) {
        if (createErr?.response?.status === 401 || createErr?.response?.status === 403) {
          throw createErr;
        }
        response = await runWithRefresh((token) =>
          axiosSpotify.post(`users/${user_id}/playlists`, playlistPayload, {
            headers: { Authorization: "Bearer " + token },
          })
        );
      }

      const playlistId = response.data.id;

      // Use modern POST playlists/{id}/items with fallback to legacy tracks
      try {
        await runWithRefresh((token) =>
          axiosSpotify.post(`playlists/${playlistId}/items`, { uris }, {
            headers: { Authorization: "Bearer " + token },
          })
        );
      } catch (addErr: any) {
        if (addErr?.response?.status === 401 || addErr?.response?.status === 403) {
          throw addErr;
        }
        await runWithRefresh((token) =>
          axiosSpotify.post(`playlists/${playlistId}/tracks`, { uris }, {
            headers: { Authorization: "Bearer " + token },
          })
        );
      }

      if (settings.coverFile) {
        try {
          const imageData = await coverFileToJpegBase64(settings.coverFile);
          await uploadPlaylistCover(playlistId, imageData, access_token);
        } catch (coverError: any) {
          console.error("Playlist created, but cover upload failed:", coverError);
          if (coverError?.status === 403) {
            manageAlerts(
              setError,
              "Playlist created, but Spotify denied cover upload (missing ugc-image-upload scope). Disconnect and reconnect Spotify.",
              8000
            );
          } else {
            manageAlerts(
              setError,
              `Playlist created, but Spotify could not upload the cover image (${coverError?.message || "upload failed"}).`,
              8000
            );
          }
        }
      }

      setIsRecommendations(false);
      setRecommendations([]);
      setExcludedTrackIds(new Set());
      setRecommendationContext(null);

      const spotify_link = response.data.external_urls.spotify;
      const success_msg = `<h4>Playlist created successfully!</h4> <a class="link" rel="noopener noreferrer" target="_blank" href="${spotify_link}">PLAY ON SPOTIFY</a>`;

      manageAlerts(setSuccess, success_msg, 10000);
      return true;
    } catch (err: any) {
      console.error("Error creating playlist:", err);
      if (err?.response?.status === 403) {
        manageAlerts(setError, "Spotify denied playlist creation due to missing permissions. Please disconnect and reconnect Spotify.", 8000);
      } else {
        manageAlerts(setError, "Error creating spotify playlist, please try again");
      }
      return false;
    } finally {
      setIsCreatingPlaylist(false);
    }
  };

  return (
    <main className="relative">
      {isLoading && <LoadingScreen />}
      <Navbar isHamburger={isHamburger} setIsHamburger={setIsHamburger} setTheme={setTheme} />
      
      <Recommendations
        isRecommendations={isRecommendations}
        setIsRecommendations={setIsRecommendations}
        recommendations={recommendations}
        setRecommendations={setRecommendations}
        onRemoveTrack={(id) => {
          setExcludedTrackIds((current) => new Set(current).add(id));
          setRecommendations((current) => current.filter((track) => track.id !== id));
        }}
        refreshRecommendations={() => recommendationContext && fetchRecommendations(false, recommendationContext.features, recommendationContext.discoverNewMusic, trackCount, 0, true)}
        addMoreTracks={(count) => recommendationContext && fetchRecommendations(true, recommendationContext.features, recommendationContext.discoverNewMusic, trackCount, count)}
        createPlaylist={createPlaylist}
        isProcessing={isProcessing}
        isCreatingPlaylist={isCreatingPlaylist}
        theme={theme}
        playlistSettings={playlistSettings}
      />

      <div className="fixed top-20 xl:top-10 inset-x-0 z-30 flex flex-col items-center gap-2 px-4 pointer-events-none">
        {error && <Alert type="error" message={error} relativeClasses="bg-error alert-error pointer-events-auto shadow-lg max-w-xl" />}
        {success && <Alert type="success" message={success} relativeClasses="bg-success alert-success pointer-events-auto shadow-lg max-w-xl" />}
      </div>

      <section className="relative md:flex md:flex-row md:gap-1">
        <SideNav setTheme={setTheme} theme={theme} user={user} setSelectedTab={setSelectedTab} selectedTab={selectedTab} isHamburger={isHamburger} />

        <div className="p-2">
          <section className={`${selectedTab === "weather x time" ? "flex" : "hidden"} flex-col gap-2 md:gap-4`}>
            <Weather setWeatherStatus={setWeatherStatus} weatherStatus={weatherStatus} setError={setError} />
            
            <section className="flex flex-col lg:flex-row gap-2 md:gap-4">
              <UsersTopArtists setIsLoading={setIsLoading} user_id={user_id || ""} theme={theme} />
              
              <section className="flex flex-col gap-3 lg:max-w-[350px]">
                <div className="collapse collapse-arrow bg-base-200 w-full max-w-xl shadow-md">
                  <input type="checkbox" />
                  <div className="collapse-title text-2xl font-medium text-accent">Filters</div>
                  <div className="collapse-content">
                    <div className="rounded-2xl bg-base-100 p-4">
                      <div className="flex flex-col gap-2 mb-2">
                        <h2 className="text-accent text-xl font-bold">Priority</h2>
                        <div className="join">
                          {(["Weather", "Balanced", "Time"] as RecommendationPriority[]).map((p) => (
                            <input
                              key={p}
                              className="join-item btn btn-outline btn-accent btn-xs rounded-full"
                              type="radio"
                              name="options"
                              aria-label={p}
                              checked={priority === p}
                              onChange={() => setPriority(p)}
                            />
                          ))}
                        </div>
                      </div>
                      <Genres selectedGenres={selectedGenres} setSelectedGenres={setSelectedGenres} />
                    </div>
                  </div>
                </div>
                <label className="flex flex-col gap-2 rounded-box border border-base-300 p-3">
                  <span className="flex items-center justify-between gap-2 font-semibold"><span>Tracks to generate</span><output className="badge badge-primary">{trackCount}</output></span>
                  <span className="text-xs opacity-70">Choose the size of this playlist.</span>
                  <input className="range range-primary range-sm" type="range" min="5" max="100" step="5" value={trackCount} onChange={(event) => setTrackCount(Number(event.target.value))} />
                  <span className="flex justify-between text-xs opacity-60"><span>5 tracks</span><span>100 tracks</span></span>
                </label>
                <button className="btn btn-primary w-full max-w-xl drop-shadow-lg" onClick={() => fetchRecommendations(false)}>
                  {isProcessing ? (
                    <><span className="loading loading-spinner"></span>Getting Recommendations...</>
                  ) : (
                    "Get Recommendations"
                  )}
                </button>
              </section>
            </section>
          </section>

          <section className={`${selectedTab === "mood x activity" ? "flex" : "hidden"} flex-col gap-4 mt-16 md:mt-16 xl:mt-0`}>
            <MoodActivityRecommendations
              selectedGenres={selectedGenres}
              setSelectedGenres={setSelectedGenres}
              isProcessing={isProcessing}
              onGenerate={(features, discoverNewMusic, count) => fetchRecommendations(false, features, discoverNewMusic, count)}
              trackCount={trackCount}
              setTrackCount={setTrackCount}
            />
          </section>
          <section className={`${selectedTab === "user x custom" ? "flex" : "hidden"} flex-col gap-4 mt-16 md:mt-16 xl:mt-0`}>
            <CustomRecommendations
              weatherStatus={weatherStatus}
              priority={priority}
              selectedGenres={selectedGenres}
              setSelectedGenres={setSelectedGenres}
              isProcessing={isProcessing}
              onGenerate={(features, discoverNewMusic, count) => fetchRecommendations(false, features, discoverNewMusic, count)}
              trackCount={trackCount}
              setTrackCount={setTrackCount}
            />
          </section>
        </div>
      </section>
    </main>
  );
};

export default Home;
