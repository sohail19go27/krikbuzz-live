import "dotenv/config";
import { createServer } from "node:http";
import { connectToDatabase } from "./db.js";
import { seedDatabase } from "./seed.js";
import { app, initializeRealtime } from "./app.js";
import { startDemoSimulator } from "./services/simulator.js";

const port = process.env.PORT || 4000;

const server = createServer(app);
initializeRealtime(server);

async function start(): Promise<void> {
  await connectToDatabase();
  await seedDatabase();
  startDemoSimulator();
  server.listen(port, () => {
    console.log(`Krikbuzz Live API listening on port ${port}`);
  });
}

start().catch((error: unknown) => {
  console.error("Failed to start server:", error);
  process.exitCode = 1;
});
