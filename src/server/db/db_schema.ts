import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Minimal M0 schema placeholder; full persistence tables land in Milestone M3. */
export const settingsTable = sqliteTable("settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
