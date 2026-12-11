import React, { useEffect, useState, FC } from "react";
import { getUsersTopArtists } from "@/utils/usersTopArtists";
import getAccessToken from "@/utils/getAccessToken";
import Image from "next/image";
import SpotifyIcon from "@/components/SpotifyIcon";
import { SpotifyArtist } from "@/types/spotify";

interface UsersTopArtistsProps {
  user_id: string;
  setIsLoading: React.Dispatch<React.SetStateAction<boolean>>;
  theme: string;
}

const UsersTopArtists: FC<UsersTopArtistsProps> = ({
  user_id,
  setIsLoading,
  theme,
}) => {
  const [usersTopArtists, setUsersTopArtists] = useState<SpotifyArtist[] | null>(
    null
  );

  useEffect(() => {
    const fetchUsersTopArtists = async () => {
      if (!user_id) {
        setIsLoading(false);
        return;
      }
      try {
        const access_token = await getAccessToken();
        const data = await getUsersTopArtists(user_id, access_token);
        console.log(data);
        setUsersTopArtists(data);
      } catch (err) {
        console.log(err);
      }
      setTimeout(() => {
        // Setting 1 seconds delay, assuming the rendering time.
        setIsLoading(false);
      }, 1000);
    };

    fetchUsersTopArtists();
  }, [user_id, setIsLoading]);

  return (
    <main className="grid min-w-0 max-w-full gap-2 overflow-hidden rounded-xl bg-base-200 p-2 shadow-md md:p-4">
      <h1 className="text-3xl md:text-4xl font-semibold">
        Your Recent Top Artists
      </h1>
      {usersTopArtists?.length === 0 ? (
        <div className="break-words bg-base-200 p-4 flex flex-col max-w-xs gap-2">
          <h1 className="text-2xl">No top artists.</h1>
          <p>
            It may be that your Spotify account is new or you haven&apos;t
            listened much songs in recent time, no worries you can choose upto 5
            geners from below and then you&apos;ll get recommendations based on
            those genres.
          </p>
        </div>
      ) : (
        <section className="w-full min-w-0 overflow-x-auto pb-1">
          <div className="grid w-max grid-cols-3 place-items-center gap-2">
          {usersTopArtists?.map((artist) => (
            <div
              className="flex flex-col p-2 bg-base-100 rounded-lg"
              key={artist.id}
            >
              <div className="relative">
                <Image
                  className="h-44 w-44 object-cover shadow-lg"
                  src={artist.images[1]?.url || artist.images[0]?.url || "https://picsum.photos/240"}
                  alt={artist.name}
                  width={240}
                  height={240}
                />
              </div>
              <h2 className="break-words mt-1">{artist.name}</h2>
              <a
                className="flex flex-row gap-1 py-1"
                rel="noopener noreferrer"
                target="_blank"
                href={artist.external_urls.spotify}
              >
                <SpotifyIcon theme={theme} width={16} height={16} />
                <p className="text-xs self-center">LISTEN ON SPOTIFY</p>
              </a>
              <div
                className="tooltip tooltip-secondary"
                data-tip="Recent Global Popularity"
              >
                <progress
                  className="progress progress-secondary"
                  value={artist.popularity}
                  max="100"
                ></progress>
              </div>
            </div>
          ))}
          </div>
        </section>
      )}
    </main>
  );
};

export default UsersTopArtists;
