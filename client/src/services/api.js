import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
});

export const getAssetUrl = (url) => {
  if (!url || /^(https?:|data:|blob:)/i.test(url)) return url || "";
  const apiOrigin = new URL(api.defaults.baseURL, window.location.origin).origin;
  return new URL(url, apiOrigin).toString();
};

api.interceptors.request.use((config) => {
  const token = window.localStorage.getItem("bookswapToken");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export default api;