import "dotenv/config";
import mongoose from "mongoose";
import { connectToDatabase } from "./db.js";
import { seedDatabase } from "./seed.js";

async function seed(): Promise<void> {
  await connectToDatabase();
  await seedDatabase();
}

seed()
  .then(async () => {
    console.log("Seed data upserted successfully");
    await mongoose.disconnect();
  })
  .catch(async (error: unknown) => {
    console.error("Failed to seed database:", error);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
