import { sql } from "drizzle-orm";
import {
  boolean, char, check, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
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
  /* Worked out from the coordinates on the server, never taken from the form. */
  city: text("city").notNull(),
  state: text("state"),
  cc: char("cc", { length: 2 }).notNull(),
  country: text("country").notNull(),
  tz: text("tz").notNull(),
  currency: char("currency", { length: 3 }).notNull(),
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
  index("events_near").on(t.status, t.lat, t.lng),
  index("events_country").on(t.cc, t.status, t.endsAt),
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

/* The world, from GeoNames. Filled by "pnpm admin world". */
export const countries = pgTable("countries", {
  cc: char("cc", { length: 2 }).primaryKey(),
  name: text("name").notNull(),
  key: text("key").notNull(),
  continent: char("continent", { length: 2 }).notNull(),
  currency: char("currency", { length: 3 }).notNull(),
  population: integer("population").notNull(),
});
export const states = pgTable("states", {
  code: text("code").primaryKey(),
  cc: char("cc", { length: 2 }).notNull(),
  name: text("name").notNull(),
  key: text("key").notNull(),
}, (t) => [index("states_cc").on(t.cc), index("states_key").on(t.key.op("text_pattern_ops"))]);
/** Every city, town and larger village: about 238,000. */
export const areas = pgTable("areas", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  cc: char("cc", { length: 2 }).notNull(),
  state: text("state"),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  population: integer("population").notNull(),
  tz: text("tz").notNull(),
}, (t) => [index("areas_at").on(t.lat, t.lng), index("areas_state").on(t.cc, t.state, t.population)]);
/** Every name an area is searched by, in its own and other languages. */
export const areaNames = pgTable("area_names", {
  key: text("key").notNull(),
  areaId: integer("area_id").notNull(),
  /** The population, or a tenth of it when this is not the name we show. */
  weight: integer("weight").notNull(),
}, (t) => [index("area_names_key").on(t.key.op("text_pattern_ops"))]);

/* Answers from outside services, kept so each question is asked once. */
export const spots = pgTable("spots", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  thumb: text("thumb").notNull(),
  file: text("file").notNull(),
  image: text("image"),
  about: text("about"),
  author: text("author"),
  license: text("license"),
  licenseUrl: text("license_url"),
  fetchedAt: time("fetched_at").notNull().defaultNow(),
});
export const answers = pgTable("answers", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  fetchedAt: time("fetched_at").notNull().defaultNow(),
});
