"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/staff", label: "Queue" },
  { href: "/staff/requests", label: "Requests" },
  { href: "/staff/orders", label: "Orders" },
  { href: "/staff/stock", label: "Stock" },
  { href: "/staff/catalogue/import", label: "Catalogue import" },
  { href: "/staff/enquiries", label: "Enquiries" },
  { href: "/staff/schools", label: "Schools" },
  { href: "/staff/settings/zones", label: "Delivery zones" },
];

export function StaffNav() {
  const path = usePathname();
  return (
    <ul className="mt-3 flex gap-1 overflow-x-auto text-sm md:mt-6 md:block md:space-y-1">
      {LINKS.map((l) => {
        const active = l.href === "/staff" ? path === "/staff" : path.startsWith(l.href);
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "block whitespace-nowrap rounded bg-emerald-50 px-2 py-1.5 font-medium text-emerald-700"
                  : "block whitespace-nowrap rounded px-2 py-1.5 text-ink-700 hover:bg-ivory-100"
              }
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
