import { pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

// Repeating the same shape across tables is schema data, not duplicated logic.
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 255 }).notNull(),
  displayName: varchar("display_name", { length: 80 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 255 }).notNull(),
  displayName: varchar("display_name", { length: 80 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 255 }).notNull(),
  displayName: varchar("display_name", { length: 80 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Multi-line column chains are one field, not four statements.
export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// The same goes for repeated type members.
export type Account = {
  id: string;
  email: string;
  displayName: string;
  createdAt: Date;
};

export type Member = {
  id: string;
  email: string;
  displayName: string;
  createdAt: Date;
};
