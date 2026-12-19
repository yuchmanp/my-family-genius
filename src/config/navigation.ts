export interface NavArea {
  name: string;
  href: string;
  icon: string;
  description: string;
  // Hidden from kids in the nav; the route and its RLS policies enforce the
  // same restriction independently, so hiding the tile is a UX nicety, not
  // the actual access control.
  parentOnly?: boolean;
}

export const navAreas: NavArea[] = [
  {
    name: "Calendar",
    href: "/calendar",
    icon: "📅",
    description: "View and manage your schedule",
  },
  {
    name: "Supermarket",
    href: "/supermarket",
    icon: "🛒",
    description: "Shopping lists",
  },
  {
    name: "Meal Plan",
    href: "/meal-plan",
    icon: "🍽️",
    description: "Weekly meal plan and recipes",
    parentOnly: true,
  },
  {
    name: "Chores",
    href: "/chores",
    icon: "🧹",
    description: "Household tasks and assignments",
  },
  {
    name: "Home Projects",
    href: "/home-projects",
    icon: "🔨",
    description: "Track home improvement projects",
  },
  {
    name: "School Tests",
    href: "/school-tests",
    icon: "📝",
    description: "Track upcoming tests and grades",
  },
  {
    name: "Messages",
    href: "/messages",
    icon: "💬",
    description: "Family message board",
  },
];
