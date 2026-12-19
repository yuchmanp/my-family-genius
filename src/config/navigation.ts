export interface NavArea {
  name: string;
  href: string;
  icon: string;
  /** Label for the phone tab bar, which has room for about 8 characters. */
  short: string;
  description: string;
  // Hidden from kids in the nav; the route and its RLS policies enforce the
  // same restriction independently, so hiding the tile is a UX nicety, not
  // the actual access control.
  parentOnly?: boolean;
}

export const navAreas: NavArea[] = [
  {
    name: "Calendar",
    short: "Calendar",
    href: "/calendar",
    icon: "📅",
    description: "View and manage your schedule",
  },
  {
    name: "Supermarket",
    short: "Shop",
    href: "/supermarket",
    icon: "🛒",
    description: "Shopping lists",
  },
  {
    name: "Meal Plan",
    short: "Meals",
    href: "/meal-plan",
    icon: "🍽️",
    description: "Weekly meal plan and recipes",
    parentOnly: true,
  },
  {
    name: "Chores",
    short: "Chores",
    href: "/chores",
    icon: "🧹",
    description: "Household tasks and assignments",
  },
  {
    name: "Home Projects",
    short: "Projects",
    href: "/home-projects",
    icon: "🔨",
    description: "Track home improvement projects",
  },
  {
    name: "School Tests",
    short: "Tests",
    href: "/school-tests",
    icon: "📝",
    description: "Track upcoming tests and grades",
  },
  {
    name: "Messages",
    short: "Chat",
    href: "/messages",
    icon: "💬",
    description: "Family message board",
  },
];
