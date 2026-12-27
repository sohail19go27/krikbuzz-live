import "dotenv/config";
import bcrypt from "bcryptjs";
import { Match } from "./models/Match.js";
import { User } from "./models/User.js";

export async function seedDatabase(): Promise<void> {
  const passwordHash = await bcrypt.hash("Admin123!", 12);
  await User.updateOne(
    { email: "admin@krikbuzz.live" },
    {
      $setOnInsert: {
        email: "admin@krikbuzz.live",
        passwordHash,
        name: "Krikbuzz Admin",
        role: "admin"
      }
    },
    { upsert: true }
  );

  await Match.updateOne(
    { _id: "demo" },
    {
      $set: {
        teamA: "India",
        teamB: "Australia",
        status: "live"
      }
    },
    {
      upsert: true,
      setDefaultsOnInsert: true,
      timestamps: true
    }
  );
}
