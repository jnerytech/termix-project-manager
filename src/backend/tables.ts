import {
  defineTable,
  id,
  refUser,
  text,
  timestamp,
} from "@termix-ssh/plugin-sdk/db";

// Stored as p_project_manager_notes. The prefix comes from the plugin id.
export const notes = defineTable(
  "notes",
  {
    id: id(),
    userId: refUser(),
    text: text().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  {
    indexes: [
      { name: "idx_p_project_manager_notes_user_id", columns: ["userId"] },
    ],
  },
);

// termix-plugin migrations reads this list.
export const tables = [notes];
