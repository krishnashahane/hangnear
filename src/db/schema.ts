import { sql } from "drizzle-orm";
import {
  boolean, check, doublePrecision, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });

/* Accounts (shape required by Better Auth) */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role", { enum: ["member", "owner"] }).notNull().default("member"),
  lockedUntil: time("locked_until"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [check("user_role", sql`${t.role} in ('member','owner')`)]);

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  expiresAt: time("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [index("session_user").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: time("access_token_expires_at"),
  refreshTokenExpiresAt: time("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: time("expires_at").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

/* hangnear */
export const photos = pgTable("photos", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  thumbUrl: text("thumb_url").notNull(),
  color: text("color").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("photos_owner").on(t.ownerId)]);

export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  photoId: uuid("photo_id").notNull().references(() => photos.id),
  city: text("city").notNull(),
  category: text("category").notNull(),
  title: text("title").notNull(),
  details: text("details").notNull(),
  placeId: text("place_id"),
  venue: text("venue").notNull(),
  address: text("address").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  startsAt: time("starts_at").notNull(),
  endsAt: time("ends_at").notNull(),
  price: integer("price").notNull().default(0),
  link: text("link"),
  status: text("status", { enum: ["approved", "rejected"] }).notNull().default("approved"),
  note: text("note"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [
  index("events_public").on(t.city, t.status, t.endsAt),
  index("events_owner").on(t.ownerId),
  uniqueIndex("events_photo").on(t.photoId),
  check("events_status", sql`${t.status} in ('approved','rejected')`),
  check("events_times", sql`${t.endsAt} > ${t.startsAt}`),
  check("events_price", sql`${t.price} >= 0`),
]);

export const interests = pgTable("interests", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.eventId] }), index("interests_event").on(t.eventId)]);

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  reporterId: text("reporter_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  details: text("details").notNull().default(""),
  resolvedAt: time("resolved_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("reports_once").on(t.eventId, t.reporterId)]);

/** Fixed-window counters. Keys are keyed hashes, never raw addresses or emails. */
export const hits = pgTable("hits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: time("reset_at").notNull(),
}, (t) => [index("hits_reset").on(t.resetAt)]);
