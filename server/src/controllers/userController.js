import crypto from "crypto";
import User from "../models/User.js";
import { generateToken } from "../utils/generateToken.js";
import {
  sendAccountCreatedEmail,
  sendPasswordResetEmail,
  isEmailConfigured,
} from "../services/emailService.js";

const isValidEmail = (email = "") => /^\S+@\S+\.\S+$/.test(email);
const isStrongPassword = (password = "") =>
  password.length >= 8 &&
  /[A-Z]/.test(password) &&
  /[a-z]/.test(password) &&
  /[0-9]/.test(password) &&
  /[^A-Za-z0-9]/.test(password);

const MAX_AVATAR_LENGTH = 300000;

// Accept a small inline image or a plain URL; ignore anything else rather than
// failing the whole registration.
const sanitizeAvatar = (value = "") => {
  const avatar = typeof value === "string" ? value.trim() : "";

  if (!avatar || avatar.length > MAX_AVATAR_LENGTH) return "";

  return /^(data:image\/(png|jpe?g|webp);base64,|https?:\/\/)/i.test(avatar) ? avatar : "";
};

const serializeUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  about: user.about || "",
  avatar: user.avatar || "",
  analysisHistory: user.analysisHistory || [],
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

export const registerUser = async (req, res) => {
  try {
    const name = req.body.name?.trim();
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password || "";

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email, and password are required",
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ message: "Please enter a valid email address" });
    }

    if (!isStrongPassword(password)) {
      return res.status(400).json({
        message: "Password must be at least 8 characters and include uppercase, lowercase, number, and symbol",
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({ message: "User already exists" });
    }

    const newUser = await User.create({
      name,
      email,
      password,
      avatar: sanitizeAvatar(req.body.avatar),
    });

    sendAccountCreatedEmail({ to: email, name }).catch((error) => {
      console.error("Account email failed:", error.message);
    });

    return res.status(201).json({
      message: "User registered successfully",
      token: generateToken(newUser._id),
      user: serializeUser(newUser),
    });
  } catch (error) {
    console.error("Register error:", error);

    if (error.code === 11000) {
      return res.status(409).json({ message: "User already exists" });
    }

    return res.status(500).json({ message: "Server error during registration" });
  }
};

export const loginUser = async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password || "";

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email });

    if (!user || !(await user.matchPassword(password))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    return res.json({
      message: "Login successful",
      token: generateToken(user._id),
      user: serializeUser(user),
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ message: "Server error during login" });
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();

    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ message: "Please enter a valid email address" });
    }

    if (!isEmailConfigured()) {
      return res.status(503).json({ message: "Password reset email is not configured. Please contact the application administrator." });
    }

    const user = await User.findOne({ email });

    if (user) {
      const resetToken = crypto.randomBytes(32).toString("hex");
      const hashedToken = crypto
        .createHash("sha256")
        .update(resetToken)
        .digest("hex");

      user.passwordResetToken = hashedToken;
      user.passwordResetExpires = new Date(Date.now() + 15 * 60 * 1000);
      await user.save({ validateBeforeSave: false });

      const frontendUrl =
        process.env.FRONTEND_URL ||
        process.env.CLIENT_URL ||
        (process.env.NODE_ENV === "production" ? "https://ai-interview-bot-xlmz.vercel.app" : "http://localhost:5173");
      const resetUrl = `${frontendUrl.replace(/\/$/, "")}/reset-password/${resetToken}`;

      try {
        await sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          resetUrl,
        });
      } catch (error) {
        // Keep the public response independent of whether the account exists.
        console.error("Password reset email failed:", error.message);
      }
    }

    return res.json({
      message:
        "If an account exists and email delivery is available, a reset link will arrive shortly. Check your spam folder too.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    return res.status(500).json({ message: "Server error while requesting password reset" });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const token = req.params.token;
    const password = req.body.password || "";

    if (!token) {
      return res.status(400).json({ message: "Reset token is required" });
    }

    if (!isStrongPassword(password)) {
      return res.status(400).json({
        message:
          "Password must be at least 8 characters and include uppercase, lowercase, number, and symbol",
      });
    }

    const hashedToken = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    const user = await User.findOne({
      passwordResetToken: hashedToken,
      passwordResetExpires: { $gt: new Date() },
    }).select("+passwordResetToken +passwordResetExpires");

    if (!user) {
      return res.status(400).json({ message: "Password reset link is invalid or expired" });
    }

    user.password = password;
    user.passwordResetToken = "";
    user.passwordResetExpires = null;
    await user.save();

    return res.json({
      message: "Password reset successfully",
      token: generateToken(user._id),
      user: serializeUser(user),
    });
  } catch (error) {
    console.error("Reset password error:", error);
    return res.status(500).json({ message: "Server error while resetting password" });
  }
};

export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.json({
      message: "Profile fetched successfully",
      user: serializeUser(user),
    });
  } catch (error) {
    console.error("Profile fetch error:", error);
    return res.status(500).json({ message: "Server error while fetching profile" });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const about = typeof req.body.about === "string" ? req.body.about.trim() : user.about;
    const avatar =
      typeof req.body.avatar === "string" ? sanitizeAvatar(req.body.avatar) : user.avatar;

    if (name) {
      user.name = name;
    }

    user.about = about;
    user.avatar = avatar;

    await user.save();

    return res.json({
      message: "Profile updated successfully",
      user: serializeUser(user),
    });
  } catch (error) {
    console.error("Profile update error:", error);
    return res.status(500).json({ message: "Server error while updating profile" });
  }
};
