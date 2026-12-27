import type { SVGProps } from "react";
import type { CategoryId } from "@/lib/types";

const line = {
  calendar: "M4 7.5A3.5 3.5 0 0 1 7.500 4h9A3.500 3.500 0 0 1 20 7.500v9a3.500 3.500 0 0 1-3.500 3.500h-9A3.500 3.500 0 0 1 4 16.500zM4 9.500h16M8.500 13.500h.01M12 13.500h.01M15.500 13.500h.01M8.500 16.500h.01M12 16.500h.01",
  map: "m3.500 7 5.500-2.500 6 2.500 5.500-2.500V17L15 19.500 9 17l-5.500 2.500zM9 4.500V17M15 7v12.500",
  explore: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM15.500 8.500l-2 5-5 2 2-5z",
  search: "M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500 20 20",
  back: "M19 12H5M11 6l-6 6 6 6",
  forward: "M5 12h14M13 6l6 6-6 6",
  left: "m14.500 6-6 6 6 6", right: "m9.500 6 6 6-6 6", down: "m6 9.500 6 6 6-6",
  close: "M6.500 6.500l11 11M17.500 6.500l-11 11", check: "m5 12.500 4.500 4.500L19 7.500", plus: "M12 5v14M5 12h14", minus: "M5 12h14",
  filter: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zM9 14.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z",
  share: "M12 15V3.500M8 7l4-3.500L16 7M6.500 11H6a2 2 0 0 0-2 2v5.500a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V13a2 2 0 0 0-2-2h-.5",
  star: "m12 3.800 2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z",
  list: "M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01",
  reset: "M4.500 12a7.500 7.500 0 1 0 2.300-5.400L4.500 9M4.500 4.500V9H9",
  globe: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17",
  phone: "M6 4h3l1.500 4-2 1.500a11 11 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2.200 2A16 16 0 0 1 4 6.200 2 2 0 0 1 6 4z",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.500 20c.8-3.600 3.700-5.500 7.500-5.500s6.700 1.900 7.500 5.500",
  flag: "M5.500 21V4.500h11l-2 4 2 4h-11", camera: "M4 8.500h3.500L9 6h6l1.500 2.500H20V19H4zM12 10.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  edit: "M4 20l1-4.500L15.500 5l3.500 3.500L8.500 19z", trash: "M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13",
  bell: "M6.500 16.500V11a5.500 5.500 0 0 1 11 0v5.500l1.500 1.500H5zM10 20.500h4M12 5.500V4",
  chat: "M5 5.500h14a1.500 1.500 0 0 1 1.500 1.500v8.500A1.500 1.500 0 0 1 19 17h-7l-4.500 3.500V17H5a1.500 1.500 0 0 1-1.500-1.500V7A1.500 1.500 0 0 1 5 5.500zM8 9.800h8M8 12.800h5",
  reply: "M9.5 6.5 4.500 11.500l5 5M5 11.500h8.500a6 6 0 0 1 6 6v1", copy: "M9 8.500h10.500V20H9zM15 8.500V4H4.500v11.500H9",
  shield: "M12 3.500 5 6v6c0 4.200 2.800 7 7 8.500 4.200-1.500 7-4.300 7-8.500V6zM9 12l2.200 2.200L15 10.500", download: "M12 4v11M8 11l4 4 4-4M5 20h14", ticket: "M4 7.500h16v3a1.500 1.500 0 0 0 0 3v3H4v-3a1.500 1.500 0 0 0 0-3z",
};
const solid = {
  pin: "M12 2.500a7 7 0 0 0-7 7c0 4.800 7 12 7 12s7-7.200 7-12a7 7 0 0 0-7-7zm0 9.600a2.600 2.600 0 1 1 0-5.200 2.600 2.600 0 0 1 0 5.200z",
  more: "M5.500 10.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600zm6.500 0a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600zm6.500 0a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600z",
  flame: "M12.600 2.500c.5 3.600 5.900 5.700 5.900 11.200a6.500 6.500 0 0 1-13 0c0-2.600 1.300-4.400 2.700-5.700.2 1.500.8 2.300 1.600 2.700-.3-3.400.7-6.300 2.800-8.200z",
  arrow: "M20.500 3.500 3.500 10.600l7.200 2.700 2.700 7.200z",
  starred: line.star,
  food: "M6.500 3v7.500a2 2 0 0 0 1.300 1.900V21h1.900v-8.600A2 2 0 0 0 11 10.500V3H9.700v6H9.300V3H8.200v6h-.4V3zM17.500 3c-2.500.5-4 3.500-4 7v3.500h2.100V21h1.900z",
  music: "M9 5v9.200a3.300 3.300 0 1 0 2 3V8.500l7-1.700v5.400a3.300 3.300 0 1 0 2 3V2.500z",
  culture: "M12 3 3 7.500V9.500h18V7.500zM5 11v6H4v3h16v-3h-1v-6h-2.500v6h-3v-6h-3v6h-3v-6z",
  nightlife: "M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500zM16 3l.9 2.100L19 6l-2.100.9L16 9l-.9-2.100L13 6l2.100-.9z",
  outdoors: "M12 2.500 6.500 9.500H9L5 15.500h5.800V21h2.400v-5.500H19l-4-6h2.500z",
  fitness: "M2.500 10h1.700V7.500h3v3.300h9.600V7.500h3V10h1.700v4h-1.700v2.500h-3v-3.300H7.200v3.300h-3V14H2.500z",
  learning: "M12 4 1.500 9 12 14l8-3.800V16H22V9zM5.500 13v4c1.500 1.800 3.800 2.700 6.500 2.700s5-.9 6.500-2.700v-4L12 16.200z",
  markets: "M7.500 8V7a4.500 4.500 0 0 1 9 0v1H20l-1 13H5L4 8zm2 0h5V7a2.500 2.500 0 0 0-5 0z",
  community: "M8.500 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zm8 2a2.800 2.800 0 1 0 0 5.600 2.800 2.800 0 0 0 0-5.600zM1.500 19.500c.3-4 3.300-6.300 7-6.300s6.700 2.300 7 6.300zm15.400 0h5.600c-.2-3.300-2.700-5.700-6.200-5.700-.5 0-1 .1-1.500.2 1.200 1.300 2 3.100 2.100 5.500z",
};
export type IconName = keyof typeof line | keyof typeof solid;

export function Icon({ name, size = 20, ...rest }: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  const filled = name in solid;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false"
      fill={filled ? "currentColor" : "none"} fillRule="evenodd" stroke={filled ? "none" : "currentColor"} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d={filled ? solid[name as keyof typeof solid] : line[name as keyof typeof line]} />
    </svg>
  );
}

export const CategoryIcon = ({ id, size }: { id: CategoryId; size?: number }) => <Icon name={id} size={size} className={`cat cat-${id}`} />;

/** Two people side by side: the arch of an h leaning toward a dot. */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false">
      <path d="M11 6v36M11 29c0-7 4-10.500 9-10.500s8.500 3.500 8.500 10V42" fill="none" stroke="currentColor" strokeWidth="8.500" strokeLinecap="round" />
      <circle cx="40" cy="13" r="5.800" fill="var(--sun)" />
    </svg>
  );
}
