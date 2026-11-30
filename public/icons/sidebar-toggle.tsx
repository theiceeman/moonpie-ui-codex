import type { SVGProps } from "react";

/** Solar's linear panel outline, with the divider showing the toggle action. */
export function SidebarToggleIcon({
  collapsed,
  ...props
}: SVGProps<SVGSVGElement> & { collapsed: boolean }) {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24" {...props}>
      <path
        d="M2 11C2 7.22876 2 5.34315 3.17157 4.17157C4.34315 3 6.22876 3 10 3H14C17.7712 3 19.6569 3 20.8284 4.17157C22 5.34315 22 7.22876 22 11V13C22 16.7712 22 18.6569 20.8284 19.8284C19.6569 21 17.7712 21 14 21H10C6.22876 21 4.34315 21 3.17157 19.8284C2 18.6569 2 16.7712 2 13V11Z"
        stroke="currentColor"
        strokeWidth="2"
      />

      <path
        d={collapsed ? "M9 3V21" : "M6 3V21"}
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
      />
    </svg>
  );
}
