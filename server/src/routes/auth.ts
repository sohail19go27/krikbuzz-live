import { Router, type NextFunction, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { signAuthToken } from "../auth/token.js";
import { User } from "../models/User.js";

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().trim().min(1)
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

const router = Router();

function isDuplicateEmailError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

router.post(
  "/signup",
  async (request: Request, response: Response, next: NextFunction) => {
    const parsed = signupSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid signup details" });
      return;
    }

    const email = parsed.data.email.toLowerCase();

    try {
      const existingUser = await User.findOne({ email });
      if (existingUser) {
        response.status(409).json({ error: "Email already registered" });
        return;
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, 12);
      let user;
      try {
        user = await User.create({
          email,
          passwordHash,
          name: parsed.data.name,
          role: "fan"
        });
      } catch (error) {
        if (isDuplicateEmailError(error)) {
          response.status(409).json({ error: "Email already registered" });
          return;
        }
        throw error;
      }

      const authUser = {
        id: String(user._id),
        email: user.email,
        name: user.name,
        role: user.role
      };
      response.status(201).json({ token: signAuthToken(authUser), user: authUser });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  "/login",
  async (request: Request, response: Response, next: NextFunction) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid login details" });
      return;
    }

    try {
      const email = parsed.data.email.toLowerCase();
      const user = await User.findOne({ email });
      if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
        response.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const authUser = {
        id: String(user._id),
        email: user.email,
        name: user.name,
        role: user.role
      };
      response.status(200).json({ token: signAuthToken(authUser), user: authUser });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
