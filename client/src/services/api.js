import axios from "axios";

const API_BASE = (import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? "https://ai-interview-bot-4-pev6.onrender.com" : "http://localhost:5000")
).replace(/\/+$/, "").replace(/\/api$/, "");
const AUTH_TIMEOUT_MS = 90000;
const WAKE_TIMEOUT_MS = 120000;

let backendReadyAt = 0;
let backendWakePromise = null;

const api = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: AUTH_TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("authToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error.code === "ECONNABORTED" || error.code === "ETIMEDOUT"
        ? "The server is taking too long to respond. Please try again in a moment."
        : error.response?.data?.message ||
          error.response?.data?.error ||
          error.message ||
          "Something went wrong.";

    const normalizedError = new Error(message);
    normalizedError.status = error.response?.status;
    normalizedError.data = error.response?.data;

    return Promise.reject(normalizedError);
  }
);

export async function loginUser(credentials) {
  return authRequest("/user/login", credentials);
}

export async function wakeBackend() {
  if (Date.now() - backendReadyAt < 30000) {
    return { status: "ready" };
  }

  if (!backendWakePromise) {
    backendWakePromise = waitForReadiness()
      .finally(() => {
        backendWakePromise = null;
      });
  }

  return backendWakePromise;
}

async function waitForReadiness() {
  const deadline = Date.now() + WAKE_TIMEOUT_MS;
  do {
    try {
      const response = await axios.get(`${API_BASE}/ready`, {
        timeout: Math.min(20000, Math.max(1, deadline - Date.now())),
      });
      if (response.data?.status === "ready") {
        backendReadyAt = Date.now();
        return response.data;
      }
    } catch (error) {
      if (error.response && ![502, 503, 504].includes(error.response.status)) {
        throw new Error("The backend is unavailable. Check the API deployment URL.");
      }
    }
    if (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(3000, deadline - Date.now())));
    }
  } while (Date.now() < deadline);
  throw new Error("The backend is not ready after two minutes. Please try again shortly.");
}

async function authRequest(path, payload) {
  await wakeBackend();
  try {
    return (await api.post(path, payload)).data;
  } catch (error) {
    // Retry only when the server explicitly rejected the request before processing it.
    if (error.data?.code !== "DATABASE_NOT_READY") throw error;
    backendReadyAt = 0;
    await wakeBackend();
    return (await api.post(path, payload)).data;
  }
}

export async function registerUser(payload) {
  return authRequest("/user/register", payload);
}

export async function requestPasswordReset(email) {
  return authRequest("/user/forgot-password", { email });
}

export async function resetPassword(token, password) {
  return authRequest(`/user/reset-password/${token}`, { password });
}

export async function fetchProfile() {
  const response = await api.get("/user/profile");
  return response.data;
}

export async function updateProfile(payload) {
  const response = await api.put("/user/profile", payload);
  return response.data;
}

export async function uploadResume(formData) {
  const response = await api.post("/resume/upload", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return response.data;
}

export async function generateInterviewQuestions(payload) {
  const response = await api.post("/interview/generate", payload);
  return response.data;
}

export async function evaluateInterviewAnswer(payload) {
  const response = await api.post("/interview/evaluate", payload);
  return response.data;
}

export async function generateCodingChallenge(payload) {
  // Writing a problem with its test cases is the longest single AI call here.
  const response = await api.post("/interview/coding/generate", payload, {
    timeout: 90000,
  });
  return response.data;
}

export async function reviewCodingSubmission(payload) {
  const response = await api.post("/interview/coding/review", payload);
  return response.data;
}

export async function sendChatMessage(message, context = {}) {
  const response = await api.post("/chat", {
    message,
    context,
  });
  return response.data;
}
