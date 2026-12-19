"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  FileText,
  Calendar,
  Settings,
  ClipboardList,
  BookOpen,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import dynamic from "next/dynamic";

// Dynamically import CalendarSidebar to avoid issues with Register page imports
const CalendarSidebar = dynamic(
  () => import("@/app/register/components/CalendarSidebar").then((mod) => ({ default: mod.CalendarSidebar })),
  { ssr: false }
);

interface SidebarProps {
  userRole?: "Admin" | "Coordinator" | "Consultant" | "Viewer" | null;
  className?: string;
}

export const navigation = [
  {
    name: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    name: "MDT Register",
    href: "/register",
    icon: ClipboardList,
  },
  {
    name: "Cases",
    href: "/cases",
    icon: FileText,
  },
  {
    name: "Meetings",
    href: "/meetings",
    icon: Calendar,
  },
  {
    name: "Library",
    href: "/library",
    icon: BookOpen,
  },
  {
    name: "Settings",
    href: "/settings",
    icon: Settings,
  },
];

const SIDEBAR_STORAGE_KEY = "claritymdt_sidebar_collapsed";

export function Sidebar({ userRole, className }: SidebarProps) {
  const pathname = usePathname();
  const isRegisterPage = pathname === "/register" || pathname?.startsWith("/register/");
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "true") {
        setCollapsed(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const sidebarLogo = (
    <div
      className={cn(
        "border-b border-neutral-900 flex items-center transition-all duration-200",
        collapsed ? "px-2 py-6 justify-center" : "px-6 py-8 justify-between"
      )}
    >
      <Link
        href="/dashboard"
        className="flex items-center gap-2 min-w-0"
        title={collapsed ? "ClarityMDT" : undefined}
      >
        <img
          src="/icon.svg"
          alt="ClarityMDT Logo"
          className="h-8 w-8 rounded-lg flex-shrink-0"
        />
        {!collapsed && (
          <span className="text-xl font-bold tracking-tight text-white truncate">
            ClarityMDT
          </span>
        )}
      </Link>
      {!collapsed && (
        <button
          type="button"
          onClick={toggleCollapsed}
          title="Collapse sidebar"
          aria-label="Collapse sidebar"
          className="p-1.5 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-900 transition-colors flex-shrink-0"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  const sidebarContent = (
    <nav className={cn("space-y-1 py-4", collapsed ? "px-2" : "px-3")}>
      {collapsed && (
        <button
          type="button"
          onClick={toggleCollapsed}
          title="Expand sidebar"
          aria-label="Expand sidebar"
          className="w-full flex items-center justify-center rounded-lg p-2 mb-2 text-neutral-400 hover:text-white hover:bg-neutral-900 transition-colors"
        >
          <PanelLeftOpen className="h-4.5 w-4.5" />
        </button>
      )}
      {navigation.map((item) => {
        const Icon = item.icon;
        const isActive = pathname === item.href || pathname?.startsWith(item.href + "/");
        return (
          <Link
            key={item.name}
            href={item.href}
            title={collapsed ? item.name : undefined}
            aria-label={item.name}
            className={cn(
              "flex items-center rounded-lg text-sm font-medium transition-all duration-200",
              collapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2",
              isActive
                ? "bg-white text-black shadow-lg shadow-black/10 scale-[1.02]"
                : "text-neutral-400 hover:text-white hover:bg-neutral-900"
            )}
          >
            <Icon
              className={cn(
                "h-4.5 w-4.5 flex-shrink-0",
                isActive ? "text-black" : "text-neutral-400"
              )}
            />
            {!collapsed && <span className="truncate">{item.name}</span>}
          </Link>
        );
      })}
    </nav>
  );

  const sidebarFooter = collapsed ? null : (
    <div className="border-t border-neutral-900 px-4 py-3 text-[11px] leading-relaxed text-neutral-500">
      <p>Built to improve collaboration and efficiency in multidisciplinary team meetings.</p>
      <p className="mt-1">
        <span className="font-semibold text-neutral-300">ClarityMDT</span> &copy; 2026 All rights reserved.
      </p>
    </div>
  );

  const widthClass = collapsed ? "w-16" : "w-64";

  // For Register page, show calendar and upcoming meetings below navigation when expanded
  if (isRegisterPage) {
    return (
      <div
        className={cn(
          "flex h-full flex-col border-r border-neutral-900 bg-neutral-950 overflow-hidden transition-[width] duration-200 ease-out",
          widthClass,
          className
        )}
      >
        {sidebarLogo}
        <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-neutral-800">
          {sidebarContent}
          {!collapsed && (
            <div className="px-1 pb-8 dark">
              <CalendarSidebar />
            </div>
          )}
        </div>
      </div>
    );
  }

  // For other pages, show normal sidebar
  return (
    <div
      className={cn(
        "flex h-full flex-col border-r border-neutral-900 bg-neutral-950 transition-[width] duration-200 ease-out",
        widthClass,
        className
      )}
    >
      {sidebarLogo}
      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        {sidebarContent}
      </div>
      {sidebarFooter}
    </div>
  );
}
