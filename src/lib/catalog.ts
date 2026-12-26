import type { CategoryId } from "./types";

export const CATEGORIES: { id: CategoryId; name: string; color: string }[] = [
  { id: "food", name: "Food & drink", color: "#c4481c" },
  { id: "music", name: "Music", color: "#7446c4" },
  { id: "culture", name: "Arts & culture", color: "#1f7a5c" },
  { id: "nightlife", name: "Nightlife", color: "#2366b8" },
  { id: "outdoors", name: "Outdoors", color: "#3f7d20" },
  { id: "fitness", name: "Fitness", color: "#b5670a" },
  { id: "learning", name: "Talks & classes", color: "#a5306e" },
  { id: "markets", name: "Markets", color: "#b3261e" },
  { id: "community", name: "Community", color: "#0f7480" },
];

export const categoryById = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!;

export const REPORT_REASONS = ["Scam or misleading", "Unsafe or harmful", "Wrong details", "Spam", "Something else"] as const;
