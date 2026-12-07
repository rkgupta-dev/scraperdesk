import axios from "axios";
import toast from "@/toast";

// VUE_APP_API_URL wins; otherwise the local API on localhost, same-origin /api
// in production (put the API behind the same host, or set the env var).
const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);

export const baseUrl = process.env.VUE_APP_API_URL || (isLocal ? "http://localhost:3002/api" : "/api");

export const HTTP = axios.create({ baseURL: baseUrl });

// Every failed request toasts the server's message, unless the caller opts
// out with `{ suppressErrorToast: true }` (same convention as outreach).
HTTP.interceptors.response.use(
  (response) => response,
  (error) => {
    if (!axios.isCancel(error) && !(error.config && error.config.suppressErrorToast)) {
      const message = (error.response && error.response.data && error.response.data.message) || error.message || "Something went wrong";
      toast.error(message);
    }
    return Promise.reject(error);
  }
);
