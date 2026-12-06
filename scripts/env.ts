// Loads .env.local for scripts run through tsx (Next.js loads it itself).

import dotenv from "dotenv";
import path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config();