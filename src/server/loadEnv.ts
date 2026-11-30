// Loads .env.local (Neon-pulled vars) and .env. dotenv never overrides already-set variables.
import dotenv from 'dotenv';
import { resolveServerMode } from './frontend.ts';
dotenv.config({ path: ['.env.local', '.env'] });

// Production unless `npm run dev` (which passes --dev). Overrides any NODE_ENV copied into a
// deployed .env file so `npm start` can never mount the Vite dev server.
process.env.NODE_ENV = resolveServerMode(process.argv, process.env);
