import axios, { AxiosInstance } from "axios";

const apiBaseUrl = (process.env.NEXT_PUBLIC_BASE_URL || "").replace(/\/+$/, "");

const instance: AxiosInstance = axios.create({
  baseURL: `${apiBaseUrl}/api/`,
  headers: {
    "Content-Type": "application/json",
  },
});

const axiosSpotify: AxiosInstance = axios.create({
  baseURL: "https://api.spotify.com/v1/",
  headers: {
    "Content-Type": "application/json",
  },
});

export default instance;
export { axiosSpotify, instance as axiosConfig };
