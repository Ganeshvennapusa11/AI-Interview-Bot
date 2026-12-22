import dotenv from "dotenv";
import { pathToFileURL } from "node:url";
dotenv.config();

import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { connectDB, isDBReady, validateEnv } from "./config.js";
import userRoutes from "./routes/userRoutes.js";
import interviewRoutes from "./routes/interviewRoutes.js";
import resumeRoutes from "./routes/resumeRoutes.js";
import { protect } from "./middleware/authMiddleware.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { interviewChat } from "./controllers/interviewController.js";

export const app = express();

// Required so express-rate-limit reads the real client IP behind Vercel/Render/Nginx.
app.set("trust proxy", 1);

const configuredOrigins = process.env.FRONTEND_URLS
  ? process.env.FRONTEND_URLS.split(",").map((origin) => origin.trim()).filter(Boolean)
  : [];

const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://ai-interview-bot.vercel.app",
  "https://ai-interview-bot-xlmz.vercel.app",
  ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.replace(/\/$/, "")] : []),
  ...configuredOrigins,
];

const isAllowedOrigin = (origin = "") =>
  allowedOrigins.includes(origin) || /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin);

app.use(helmet());

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || isAllowedOrigin(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origin not allowed"), false);
    },
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many auth requests. Please try again later.",
  },
});

const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many AI requests. Please try again later.",
  },
});

// Health checks must stay responsive even if the database is unavailable.
app.get("/health", (req, res) => {
  res.set("Cache-Control", "no-store").status(200).json({ status: "ok" });
});

app.get("/ready", (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!isDBReady()) {
    return res.status(503).set("Retry-After", "3").json({ status: "starting" });
  }
  return res.status(200).json({ status: "ready" });
});

app.use("/api", (req, res, next) => {
  if (!isDBReady()) {
    return res.status(503).set("Retry-After", "3").json({
      code: "DATABASE_NOT_READY",
      message: "The database is not ready yet. Please try again shortly.",
    });
  }
  next();
});

app.use(globalLimiter);

app.use("/api/user/login", authLimiter);
app.use("/api/user/register", authLimiter);
app.use("/api/user/forgot-password", authLimiter);
app.use("/api/user/reset-password", authLimiter);

app.use("/api/user", userRoutes);
app.use("/api/interview", aiLimiter, interviewRoutes);
app.use("/api/resume", aiLimiter, resumeRoutes);
app.post("/api/chat", protect, aiLimiter, interviewChat);

app.get("/", (req, res) => {
  res.send("AI Interview Bot Backend is running successfully!");
});

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const connectWithRetry = async () => {
  try {
    await connectDB();
  } catch (error) {
    console.error("Database startup failed:", error.message);
    setTimeout(connectWithRetry, 10000);
  }
};

export const startServer = () => app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on port ${PORT}`);
  try {
    validateEnv();
    void connectWithRetry();
  } catch (error) {
    console.error("Configuration error:", error.message);
  }
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
