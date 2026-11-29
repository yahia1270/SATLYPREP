// Loads .env.local (Neon-pulled vars) and .env. dotenv never overrides already-set variables.
import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '.env'] });
