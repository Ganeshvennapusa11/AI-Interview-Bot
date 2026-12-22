import mongoose from "mongoose";

const REQUIRED_ENV_VARS = ["MONGO_URI", "JWT_SECRET"];

export const validateEnv = () => {
  const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
};

export const connectDB = async () => {
  validateEnv();

  try {
    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 20000,
      bufferCommands: false,
      maxPoolSize: 10,
    });
    console.log("MongoDB connected successfully");
  } catch (error) {
    const clusterUnavailable = ["ENOTFOUND", "ENODATA"].includes(error.code);
    const guidance = clusterUnavailable
      ? "Check that the Atlas cluster exists, is not paused, and MONGO_URI uses its current hostname."
      : "Check MONGO_URI and that your IP is allowed in Atlas Network Access.";
    throw new Error(
      `MongoDB connection failed: ${error.message}. ${guidance}`
    );
  }
};

export const isDBReady = () => mongoose.connection.readyState === 1;
