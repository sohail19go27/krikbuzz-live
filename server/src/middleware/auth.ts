import type { NextFunction, Request, Response } from "express";
import { verifyAuthToken, type AuthUser } from "../auth/token.js";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction
): void {
  const authorization = request.header("Authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    response.status(401).json({ error: "Authentication required" });
    return;
  }

  try {
    const user = verifyAuthToken(match[1]);
    if (!user) {
      response.status(401).json({ error: "Invalid or expired token" });
      return;
    }
    request.user = user;
    next();
  } catch (error) {
    if (error instanceof Error && error.message === "JWT_SECRET is not configured") {
      next(error);
      return;
    }
    response.status(401).json({ error: "Invalid or expired token" });
  }
}

export function requireAdmin(
  request: Request,
  response: Response,
  next: NextFunction
): void {
  if (request.user?.role !== "admin") {
    response.status(403).json({ error: "Admin access required" });
    return;
  }
  next();
}
