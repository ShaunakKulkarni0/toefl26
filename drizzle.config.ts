import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/server/db/db_schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: "./data/toefl26.db",
  },
});
