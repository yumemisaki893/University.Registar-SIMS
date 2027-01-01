"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSidebar, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { AlertTriangle, Archive, ArchiveRestore, Armchair, Award, BadgeCheck, BarChart3, BedDouble, BedSingle, BookCopy, BookMarked, BookOpen, BookOpenCheck, BookOpenText, Bookmark, Brain, Briefcase, BriefcaseBusiness, Bug, Building, Building2, CalendarClock, CalendarDays, Certificate, CheckCircle2, CircleUser, CircleUserRound, ClipboardCheck, ClipboardList, ClipboardPen, Code2, Coins, Copyright, Cpu, Database, DoorOpen, Dumbbell, Factory, FileBarChart, FileCheck, FileSearch, FileText, FileWarning, Fingerprint, Flag, FlaskConical, Folder, FolderKanban, FolderOpen, Footprints, Gauge, GitBranch, Globe, GraduationCap, HandMetal, Handshake, Heart, HeartHandshake, HeartPulse, Home, Hourglass, IdCard, KeyRound, Landmark, Languages, Laptop, LayoutDashboard, LayoutGrid, LayoutTemplate, Library, LibraryBig, LifeBuoy, Lightbulb, LineChart, ListChecks, Lock, MailOpen, Medal, Megaphone, MessagesSquare, Monitor, MonitorSmartphone, Network, NotebookPen, Palette, PanelTop, PenLine, PenTool, PersonStanding, PieChart, Presentation, Printer, QrCode, Receipt, RefreshCcw, RefreshCw, Repeat, Repeat2, Scale, ScanFace, School, Scroll, ScrollText, Search, Send, Settings, Shapes, ShieldAlert, ShieldCheck, SlidersHorizontal, Sparkles, Sprout, Stamp, Star, Stethoscope, Table, TrendingUp, Trophy, UserCheck, UserCog, UserPlus, UserRound, Users, UsersRound, Wallet, type LucideIcon } from "lucide-react";

// Icons are mapped client-side by name: function components cannot be
// passed from a Server Component into a Client Component. This registry
// must cover every icon name used in app-shell NAV; unknown names fall
// back to LayoutDashboard (and warn in dev).
const ICONS: Record<string, LucideIcon> = {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Armchair,
  Award,
  BadgeCheck,
  BarChart3,
  BedDouble,
  BedSingle,
  BookCopy,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  BookOpenText,
  Bookmark,
  Brain,
  Briefcase,
  BriefcaseBusiness,
  Bug,
  Building,
  Building2,
  CalendarClock,
  CalendarDays,
  Certificate,
  CheckCircle2,
  CircleUser,
  CircleUserRound,
  ClipboardCheck,
  ClipboardList,
  ClipboardPen,
  Code2,
  Coins,
  Copyright,
  Cpu,
  Database,
  DoorOpen,
  Dumbbell,
  Factory,
  FileBarChart,
  FileCheck,
  FileSearch,
  FileText,
  FileWarning,
  Fingerprint,
  Flag,
  FlaskConical,
  Folder,
  FolderKanban,
  FolderOpen,
  Footprints,
  Gauge,
  GitBranch,
  Globe,
  GraduationCap,
  HandMetal,
  Handshake,
  Heart,
  HeartHandshake,
  HeartPulse,
  Home,
  Hourglass,
  IdCard,
  KeyRound,
  Landmark,
  Languages,
  Laptop,
  LayoutDashboard,
  LayoutGrid,
  LayoutTemplate,
  Library,
  LibraryBig,
  LifeBuoy,
  Lightbulb,
  LineChart,
  ListChecks,
  Lock,
  MailOpen,
  Medal,
  Megaphone,
  MessagesSquare,
  Monitor,
  MonitorSmartphone,
  Network,
  NotebookPen,
  Palette,
  PanelTop,
  PenLine,
  PenTool,
  PersonStanding,
  PieChart,
  Presentation,
  Printer,
  QrCode,
  Receipt,
  RefreshCcw,
  RefreshCw,
  Repeat,
  Repeat2,
  Scale,
  ScanFace,
  School,
  Scroll,
  ScrollText,
  Search,
  Send,
  Settings,
  Shapes,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Stamp,
  Star,
  Stethoscope,
  Table,
  TrendingUp,
  Trophy,
  UserCheck,
  UserCog,
  UserPlus,
  UserRound,
  Users,
  UsersRound,
  Wallet,
};

export type NavItem = { label: string; href: string; icon: string; i18nKey?: string };

/**
 * Sidebar navigation with an obvious active state: primary-tinted
 * background and bold text on the current page.
 * Active = exact match, or the longest nav href that prefixes the
 * current path (so /ict/users/[id] highlights "ICT Users").
 * Labels hide on the collapsed desktop rail (icon + title remain);
 * tapping a link closes the mobile drawer.
 */
export function SidebarNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname() ?? "";
  const { setMobileOpen } = useSidebar();
  const activeHref = items
    .filter((item) => pathname === item.href || pathname.startsWith(item.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <SidebarMenu>
      {items.map((item) => {
        const Icon = ICONS[item.icon] ?? LayoutDashboard;
        if (!ICONS[item.icon] && process.env.NODE_ENV !== "production") {
          console.warn("[sidebar-nav] unknown icon \"" + item.icon + "\" for " + item.href);
        }
        const active = item.href === activeHref;
        return (
          <SidebarMenuItem key={item.href + "::" + item.label}>
            <SidebarMenuButton
              asChild
              isActive={active}
              aria-current={active ? "page" : undefined}
              title={item.label}
              className={active
                ? "bg-primary/10 font-semibold text-primary shadow-sm group-data-[state=collapsed]:md:bg-transparent group-data-[state=collapsed]:md:shadow-none"
                : undefined}
            >
              <Link href={item.href} onClick={() => setMobileOpen(false)}>
                <span
                  className={
                    "flex shrink-0 items-center justify-center group-data-[state=collapsed]:md:size-8" +
                    (active ? " rounded-md group-data-[state=collapsed]:md:bg-primary/15 group-data-[state=collapsed]:md:text-primary" : "")
                  }
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                </span>{" "}
                <span className="truncate group-data-[state=collapsed]:md:hidden">{item.label}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}
