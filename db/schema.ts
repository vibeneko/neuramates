import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";

// Each event and the roster it produced are committed with a single INSERT.
export const events = sqliteTable(
  "events",
  {
    owner: text().notNull(),
    run: text().notNull(),
    seq: integer().notNull(),
    token: text().notNull(),
    stamp: integer().notNull(),
    post: text().notNull(),
    snapshot: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.owner, t.run, t.seq] }),
    uniqueIndex("event_key").on(t.owner, t.run, t.token),
    index("recent_events").on(t.owner, t.stamp),
  ],
);

