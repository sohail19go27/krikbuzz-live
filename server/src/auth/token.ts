import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { z } from "zod";

export const authUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  name: z.string().min(1),
  role: z.enum(["fan", "admin"])
});

export type AuthUser = z.infer<typeof authUserSchema>;

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }
  return secret;
}

export function signAuthToken(user: AuthUser): string {
  const options: SignOptions = { expiresIn: "7d" };
  return jwt.sign(user, getJwtSecret(), options);
}

export function verifyAuthToken(token: string): AuthUser | null {
  const decoded = jwt.verify(token, getJwtSecret()) as JwtPayload | string;
  if (typeof decoded === "string") {
    return null;
  }
  const result = authUserSchema.safeParse(decoded);
  return result.success ? result.data : null;
}
