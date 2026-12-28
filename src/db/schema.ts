import { sql } from "drizzle-orm";
import { type AnyPgColumn,
  bigint, boolean, char, check, date, doublePrecision, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });

/* Accounts (shape required by Better Auth) */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role", { enum: ["member", "moderator", "owner"] }).notNull().default("member"),
  lockedUntil: time("locked_until"),
  /** Given by the site owner to hosts they have checked. */
  verifiedHost: boolean("verified_host").notNull().default(false),
  /** Whether friends may see what this person is interested in or going to. */
  shareActivity: boolean("share_activity").notNull().default(true),
  /** Off unless they choose it: people who have their email in their contacts may be shown their name. */
  findable: boolean("findable").notNull().default(false),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [check("user_role", sql`${t.role} in ('member','moderator','owner')`)]);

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
  /** How many people can come. Empty means no limit. */
  spots: integer("spots"),
  /** Tickets are sold here, not at the door. Only for hosts the site owner has set up for payouts. */
  ticketed: boolean("ticketed").notNull().default(false),
  /** Who it's for. Anyone but "all" needs a badge to join, checked on the server. */
  audience: text("audience", { enum: ["all", "women", "students"] }).notNull().default("all"),
  /** Events made together by "repeat" share this. */
  seriesId: uuid("series_id"),
  /** "hidden" is automatic, after several reports, until the site owner decides. */
  status: text("status", { enum: ["approved", "hidden", "rejected"] }).notNull().default("approved"),
  note: text("note"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [
  index("events_near").on(t.status, t.lat, t.lng),
  index("events_country").on(t.cc, t.status, t.endsAt),
  index("events_owner").on(t.ownerId),
  /* Events in a series share one photo. */
  index("events_photo").on(t.photoId),
  index("events_series").on(t.seriesId),
  check("events_status", sql`${t.status} in ('approved','hidden','rejected')`),
  check("events_spots", sql`${t.spots} is null or ${t.spots} between 1 and 100000`),
  check("events_times", sql`${t.endsAt} > ${t.startsAt}`),
  check("events_price", sql`${t.price} >= 0`),
  check("events_audience", sql`${t.audience} in ('all','women','students')`),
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

/* People */
export const blocks = pgTable("blocks", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  blockedId: text("blocked_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.blockedId] }), index("blocks_blocked").on(t.blockedId), check("blocks_other", sql`${t.userId} <> ${t.blockedId}`)]);

/** One row per pair, whoever asked. Friends once accepted. */
export const friends = pgTable("friends", {
  askerId: text("asker_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  otherId: text("other_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  acceptedAt: time("accepted_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.askerId, t.otherId] }), index("friends_other").on(t.otherId),
  uniqueIndex("friends_pair").on(sql`least(${t.askerId}, ${t.otherId})`, sql`greatest(${t.askerId}, ${t.otherId})`),
  check("friends_two", sql`${t.askerId} <> ${t.otherId}`),
]);

/** "Down?": one friend asks another to come to an event. Once per friend and event, whatever the answer. */
export const invites = pgTable("invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  fromId: text("from_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  toId: text("to_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  answer: text("answer", { enum: ["yes", "no"] }),
  answeredAt: time("answered_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("invites_once").on(t.eventId, t.fromId, t.toId), index("invites_to").on(t.toId, t.eventId), index("invites_from").on(t.fromId),
  check("invites_two", sql`${t.fromId} <> ${t.toId}`), check("invites_answer", sql`${t.answer} in ('yes','no')`)]);

/** Friends whose invites someone doesn't want to see. The friend isn't told. */
export const mutes = pgTable("mutes", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  mutedId: text("muted_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.mutedId] }), index("mutes_muted").on(t.mutedId), check("mutes_other", sql`${t.userId} <> ${t.mutedId}`)]);

/** A host's account id, a place's id, or a town's area id. */
export const follows = pgTable("follows", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["host", "place", "city"] }).notNull(),
  target: text("target").notNull(),
  label: text("label").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind, t.target] }), index("follows_target").on(t.kind, t.target), check("follows_kind", sql`${t.kind} in ('host','place','city')`)]);

/** Who is coming. The waitlist is served in the order people joined. */
export const going = pgTable("going", {
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  state: text("state", { enum: ["going", "waiting"] }).notNull(),
  /** Random, shown only to this person as a QR code and checked by the host at the door. */
  code: text("code").notNull().unique(),
  checkedInAt: time("checked_in_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.eventId, t.userId] }), index("going_user").on(t.userId), index("going_queue").on(t.eventId, t.state, t.createdAt), check("going_state", sql`${t.state} in ('going','waiting')`)]);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  /** The message this one answers. */
  replyTo: uuid("reply_to").references((): AnyPgColumn => messages.id, { onDelete: "set null" }),
  /** The host can keep one message at the top. */
  pinnedAt: time("pinned_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("messages_reply").on(t.replyTo), index("messages_event").on(t.eventId, t.createdAt), index("messages_user").on(t.userId), check("messages_size", sql`length(${t.body}) between 1 and 1000`)]);

/** One reaction per person per message. */
export const reactions = pgTable("reactions", {
  messageId: uuid("message_id").notNull().references(() => messages.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  emoji: text("emoji").notNull(),
}, (t) => [primaryKey({ columns: [t.messageId, t.userId] }), index("reactions_user").on(t.userId), check("reactions_size", sql`length(${t.emoji}) between 1 and 8`)]);

/** How far someone has read a chat, and whether they want to hear about new messages. Never shown to others. */
export const chatReads = pgTable("chat_reads", {
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  readAt: time("read_at").notNull().defaultNow(),
  muted: boolean("muted").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.eventId, t.userId] }), index("chat_reads_user").on(t.userId)]);

/** What someone should know. The key makes sure nobody is told the same thing twice. */
export const notices = pgTable("notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  /** A path on this site. */
  href: text("href").notNull(),
  readAt: time("read_at"),
  pushedAt: time("pushed_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("notices_once").on(t.userId, t.key), index("notices_user").on(t.userId, t.createdAt), index("notices_unsent").on(t.createdAt).where(sql`${t.pushedAt} is null`), check("notices_path", sql`${t.href} like '/%' and ${t.href} not like '//%'`)]);

/** Browsers that agreed to show notifications. */
export const pushes = pgTable("pushes", {
  endpoint: text("endpoint").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("pushes_user").on(t.userId)]);

/** Photos from people who were there. */
export const memories = pgTable("memories", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  photoId: uuid("photo_id").notNull().references(() => photos.id, { onDelete: "cascade" }),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("memories_event").on(t.eventId, t.createdAt), index("memories_user").on(t.userId), uniqueIndex("memories_photo").on(t.photoId)]);

/** One rating per person per event. The host is kept too, so ratings outlive a deleted event. */
export const ratings = pgTable("ratings", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
  hostId: text("host_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  stars: integer("stars").notNull(),
  body: text("body").notNull().default(""),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("ratings_once").on(t.eventId, t.userId), index("ratings_host").on(t.hostId, t.createdAt), index("ratings_user").on(t.userId), check("ratings_stars", sql`${t.stars} between 1 and 5`)]);

/** Friends picking an event together. Only people with the link can open it, and the id is too long to guess. */
export const polls = pgTable("polls", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  closedAt: time("closed_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("polls_owner").on(t.ownerId, t.createdAt), check("polls_title", sql`length(${t.title}) between 2 and 80`)]);

export const pollEvents = pgTable("poll_events", {
  pollId: uuid("poll_id").notNull().references(() => polls.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.pollId, t.eventId] }), index("poll_events_event").on(t.eventId)]);

/** Someone can say yes to every event that suits them. */
export const pollVotes = pgTable("poll_votes", {
  pollId: uuid("poll_id").notNull(),
  eventId: uuid("event_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.pollId, t.eventId, t.userId] }), index("poll_votes_user").on(t.userId),
  foreignKey({ columns: [t.pollId, t.eventId], foreignColumns: [pollEvents.pollId, pollEvents.eventId] }).onDelete("cascade")]);

/** Who is free tonight. Shown only to friends, and worth nothing once the evening is over. */
export const freeTonight = pgTable("free_tonight", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  until: time("until").notNull(),
}, (t) => [index("free_tonight_until").on(t.until)]);

/** Hosts who may sell tickets, and their Razorpay account. Set with `pnpm admin payee`, never from the site. */
export const payees = pgTable("payees", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [check("payees_account", sql`${t.accountId} ~ '^acc_[A-Za-z0-9]{8,30}$'`)]);

/**
 * Ticket sales. They outlive the event and both accounts, because money has to be accounted for.
 * open: a spot is held while someone pays. paid. refund: money is owed back. kept: they left too late for a refund.
 */
export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  hostId: text("host_id").references(() => user.id, { onDelete: "set null" }),
  /** In paise, as is the part that hangnear keeps. */
  amount: integer("amount").notNull(),
  fee: integer("fee").notNull(),
  state: text("state", { enum: ["open", "paid", "refund", "refunded", "kept", "expired"] }).notNull().default("open"),
  linkId: text("link_id").unique(),
  url: text("url"),
  paymentId: text("payment_id").unique(),
  holdUntil: time("hold_until").notNull(),
  endsAt: time("ends_at").notNull(),
  paidAt: time("paid_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("orders_one").on(t.eventId, t.userId).where(sql`${t.state} in ('open','paid')`),
  index("orders_event").on(t.eventId, t.state), index("orders_user").on(t.userId), index("orders_host").on(t.hostId), index("orders_todo").on(t.state, t.createdAt),
  check("orders_state", sql`${t.state} in ('open','paid','refund','refunded','kept','expired')`), check("orders_amount", sql`${t.amount} >= 100 and ${t.fee} between 0 and ${t.amount}`),
]);

/** People who asked for the weekend email, and where they want it for. No row means no email. */
export const digests = pgTable("digests", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  areaId: text("area_id").notNull(),
  lang: text("lang").notNull().default("en"),
  /** The Thursday it last went out for, so nobody gets it twice. */
  sentFor: date("sent_for"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("digests_sent").on(t.sentFor)]);

/** One link per person and event, for asking people who aren't on hangnear. Whoever has the link can answer. */
export const linkAsks = pgTable("link_asks", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  fromId: text("from_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  /** Random, and the only way in. */
  code: text("code").notNull().unique(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("link_asks_once").on(t.eventId, t.fromId), index("link_asks_from").on(t.fromId)]);

export const linkAnswers = pgTable("link_answers", {
  id: uuid("id").primaryKey().defaultRandom(),
  askId: uuid("ask_id").notNull().references(() => linkAsks.id, { onDelete: "cascade" }),
  /** A keyed code of a random cookie, so the same browser changes its answer instead of adding one. */
  guest: text("guest").notNull(),
  name: text("name").notNull(),
  answer: text("answer", { enum: ["yes", "no"] }).notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("link_answers_once").on(t.askId, t.guest), check("link_answers_answer", sql`${t.answer} in ('yes','no')`), check("link_answers_name", sql`length(${t.name}) between 2 and 40`)]);

/** A regular group of friends. */
export const crews = pgTable("crews", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** How often to ask "when are we meeting?". Empty means never. */
  every: text("every", { enum: ["week", "fortnight", "month"] }),
  nudgedAt: time("nudged_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("crews_owner").on(t.ownerId), check("crews_name", sql`length(${t.name}) between 2 and 40`), check("crews_every", sql`${t.every} in ('week','fortnight','month')`)]);

/** Not joined yet means they were asked and haven't said yes. */
export const crewPeople = pgTable("crew_people", {
  crewId: uuid("crew_id").notNull().references(() => crews.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  joinedAt: time("joined_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.crewId, t.userId] }), index("crew_people_user").on(t.userId)]);

/** An evening with friends: a few real options, and it's on once enough people pick the same one. */
export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  crewId: uuid("crew_id").references(() => crews.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  startsAt: time("starts_at").notNull(),
  tz: text("tz").notNull(),
  goal: integer("goal").notNull().default(4),
  /** The option that won. If its event is later deleted, the plan is open again. */
  chosenId: uuid("chosen_id"),
  confirmedAt: time("confirmed_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("plans_owner").on(t.ownerId), index("plans_crew").on(t.crewId, t.startsAt), index("plans_soon").on(t.startsAt), check("plans_title", sql`length(${t.title}) between 2 and 80`), check("plans_goal", sql`${t.goal} between 2 and 20`)]);

export const planOptions = pgTable("plan_options", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }),
  placeId: text("place_id"),
  /** The place's name when it was picked. */
  name: text("name").notNull(),
  n: integer("n").notNull(),
}, (t) => [uniqueIndex("plan_options_order").on(t.planId, t.n), index("plan_options_event").on(t.eventId), check("plan_options_one", sql`(${t.eventId} is null) <> (${t.placeId} is null)`)]);

export const planPeople = pgTable("plan_people", {
  planId: uuid("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  /** They said they can't come at all. */
  out: boolean("out").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.planId, t.userId] }), index("plan_people_user").on(t.userId)]);

export const planVotes = pgTable("plan_votes", {
  planId: uuid("plan_id").notNull(),
  optionId: uuid("option_id").notNull().references(() => planOptions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.optionId, t.userId] }), index("plan_votes_person").on(t.planId, t.userId),
  foreignKey({ columns: [t.planId, t.userId], foreignColumns: [planPeople.planId, planPeople.userId] }).onDelete("cascade")]);

/** "Home safe": one friend is told if someone doesn't say they're home by the time they set. */
export const homeSafe = pgTable("home_safe", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  friendId: text("friend_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  what: text("what").notNull(),
  tz: text("tz").notNull(),
  dueAt: time("due_at").notNull(),
  askedAt: time("asked_at"),
  lateAt: time("late_at"),
  doneAt: time("done_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("home_safe_one").on(t.userId).where(sql`${t.doneAt} is null`), index("home_safe_due").on(t.dueAt).where(sql`${t.doneAt} is null`), index("home_safe_friend").on(t.friendId), check("home_safe_two", sql`${t.userId} <> ${t.friendId}`), check("home_safe_what", sql`length(${t.what}) between 2 and 80`)]);

/** People going to an event alone who want to meet others doing the same, in small groups. Leaving the event leaves the group. */
export const solos = pgTable("solos", {
  eventId: uuid("event_id").notNull(),
  userId: text("user_id").notNull(),
  n: integer("n").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.eventId, t.userId] }), index("solos_group").on(t.eventId, t.n),
  foreignKey({ columns: [t.eventId, t.userId], foreignColumns: [going.eventId, going.userId] }).onDelete("cascade")]);

/** A shared bill in India. People pay each other in their own UPI app; hangnear never touches the money. */
export const splits = pgTable("splits", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  what: text("what").notNull(),
  /** In paise. */
  total: integer("total").notNull(),
  upi: text("upi").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("splits_owner").on(t.ownerId), check("splits_what", sql`length(${t.what}) between 2 and 80`), check("splits_total", sql`${t.total} between 100 and 50000000`)]);

export const splitPeople = pgTable("split_people", {
  splitId: uuid("split_id").notNull().references(() => splits.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  /** They say they paid. Only the person owed can tell for sure. */
  paidAt: time("paid_at"),
}, (t) => [primaryKey({ columns: [t.splitId, t.userId] }), index("split_people_user").on(t.userId), check("split_people_amount", sql`${t.amount} > 0`)]);

/** Someone asking the site owner to check who they are, or that a place is theirs. The note is erased once it's decided. */
export const checks = pgTable("checks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["host", "place", "women", "students"] }).notNull(),
  /** Empty unless it's about a place. */
  placeId: text("place_id").notNull().default(""),
  placeName: text("place_name").notNull().default(""),
  note: text("note").notNull().default(""),
  state: text("state", { enum: ["open", "yes", "no"] }).notNull().default("open"),
  decidedAt: time("decided_at"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("checks_once").on(t.userId, t.kind, t.placeId), uniqueIndex("checks_place").on(t.placeId).where(sql`${t.kind} = 'place' and ${t.state} = 'yes'`), index("checks_open").on(t.state, t.createdAt),
  check("checks_kind", sql`${t.kind} in ('host','place','women','students')`), check("checks_state", sql`${t.state} in ('open','yes','no')`), check("checks_about", sql`(${t.kind} = 'place') = (${t.placeId} <> '')`)]);

/** Lets someone join and host events for women or for students. Never shown to anyone else. */
export const badges = pgTable("badges", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["women", "students"] }).notNull(),
  /** People stop being students, so that one runs out. */
  until: time("until"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind] }), check("badges_kind", sql`${t.kind} in ('women','students')`)]);

/** How often an event was opened each day. Only totals: never who looked. */
export const eventViews = pgTable("event_views", {
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  n: integer("n").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.eventId, t.day] }), check("event_views_n", sql`${t.n} >= 0`)]);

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

/* Security */
/** Keys that lock stored secrets. Each is itself locked with the root key, which is never in the database. */
export const vaultKeys = pgTable("vault_keys", {
  id: text("id").primaryKey(),
  locked: text("locked").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  retiredAt: time("retired_at"),
}, (t) => [uniqueIndex("vault_one_active").on(sql`(true)`).where(sql`${t.retiredAt} is null`)]);

/** Authenticator apps. The secret is locked; recovery codes are kept only as keyed hashes. */
export const mfa = pgTable("mfa", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  secret: text("secret").notNull(),
  recovery: jsonb("recovery").$type<string[]>().notNull().default([]),
  /** Not in force until a first code proves the app is set up. */
  confirmedAt: time("confirmed_at"),
  /** The last 30-second step used, so a code seen over someone's shoulder can't be used again. */
  lastStep: integer("last_step").notNull().default(0),
});

/** Append-only. Each line holds the hash of the one before; the database refuses changes and deletions. */
export const auditLog = pgTable("audit_log", {
  seq: bigint("seq", { mode: "number" }).primaryKey(),
  at: time("at").notNull(),
  action: text("action").notNull(),
  /** A keyed code, not an account id: it can't be traced to a person once their account is gone. */
  actor: text("actor"),
  detail: jsonb("detail").$type<Record<string, string | number | boolean>>().notNull(),
  prev: text("prev").notNull(),
  hash: text("hash").notNull(),
}, (t) => [index("audit_action").on(t.action, t.at)]);

/** Signed statements of how long the log was and how it ended. */
export const auditSeals = pgTable("audit_seals", {
  seq: bigint("seq", { mode: "number" }).primaryKey(),
  hash: text("hash").notNull(),
  at: time("at").notNull(),
  key: text("key").notNull(),
  signature: text("signature").notNull(),
});

/** Browsers an account has signed in from, as a keyed hash of a random cookie. */
export const devices = pgTable("devices", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  hash: text("hash").notNull(),
  lastAt: time("last_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.hash] })]);

/** How often something happened each hour, with nothing about who. */
export const signals = pgTable("signals", {
  kind: text("kind").notNull(),
  hour: time("hour").notNull(),
  n: integer("n").notNull(),
}, (t) => [primaryKey({ columns: [t.kind, t.hour] })]);

export const alerts = pgTable("alerts", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  what: text("what").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  resolvedAt: time("resolved_at"),
});
/** Emergency switches, such as "lockdown". */
export const switches = pgTable("switches", { name: text("name").primaryKey(), on: boolean("on").notNull(), at: time("at").notNull().defaultNow() });
