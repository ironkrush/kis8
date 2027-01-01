"use client";
import { Activity, BookOpen, ChartNoAxesColumn, ClipboardList, FileText, KeyRound, LayoutDashboard, NotebookPen, ShieldCheck, UsersRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/admin", "Dashboard", LayoutDashboard],
  ["/admin/activity", "Activity", Activity],
  ["/admin/marks", "Marks", ClipboardList],
  ["/admin/analysis", "Questions", ChartNoAxesColumn],
  ["/admin/fair-play", "Fair play", ShieldCheck],
  ["/admin/lessons", "Lessons", BookOpen],
  ["/admin/tests", "Tests", FileText],
  ["/admin/homework", "Homework", NotebookPen],
  ["/admin/students", "Students", UsersRound],
  ["/admin/account", "Login", KeyRound],
] as const;

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Teacher pages" className="mt-3 grid grid-cols-3 gap-1 p-1 lg:mt-0 lg:grid-cols-1">
      {LINKS.map(([href, label, Icon]) => {
        const here = href === "/admin" ? path === href : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={here ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-2 text-sm font-bold lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-base focus-visible:outline-white ${here ? "bg-white text-brand" : "text-white/90 hover:bg-white/15"}`}
          >
            <Icon aria-hidden className="size-5" /> {label}
          </Link>
        );
      })}
    </nav>
  );
}
