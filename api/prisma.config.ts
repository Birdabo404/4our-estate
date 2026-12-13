import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  // prisma generate runs in npm ci and image builds where no database exists yet.
  // migrate and seed still fail fast when DATABASE_URL is missing.
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
