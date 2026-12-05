// Configuration lue par `npx drizzle-kit generate` (outil lancé à la demande, hors dépendances du projet).
export default {
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
};
