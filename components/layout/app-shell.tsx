import { GraduationCap } from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { GlobalSearch } from "@/components/search/global-search";
import { CampusSwitcher } from "@/components/campus/campus-switcher";
import { LocaleSwitcher } from "@/components/i18n/locale-switcher";
import { getTranslations, getLocale } from "next-intl/server";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { getActiveCampus } from "@/lib/campus/scope";
import { getAppearanceSettings, appearanceCssVars, brandFontFormat } from "@/lib/appearance/settings";
import { prisma } from "@/lib/prisma";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import type { Role } from "@/generated/prisma/client";
import { Badge } from "@/components/ui/badge";

type NavItem = { label: string; href: string; icon: string; roles: Role[]; i18nKey?: string };

/**
 * Role-based navigation (display only — server guards enforce access):
 * - ADMIN:     everything
 * - REGISTRAR: Dashboard + Students (SIS) + Enrollment + ID Generator
 * - STUDENT:   own Profile + ID Generator only
 */
const NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: "LayoutDashboard", roles: ["ADMIN", "REGISTRAR"], i18nKey: "dashboard" },
  { label: "Students", href: "/students", icon: "Users", roles: ["ADMIN", "REGISTRAR"], i18nKey: "students" },
  { label: "Enrollment", href: "/enrollment", icon: "ClipboardList", roles: ["ADMIN", "REGISTRAR"], i18nKey: "enrollment" },
  { label: "Templates", href: "/templates", icon: "LayoutTemplate", roles: ["ADMIN"] },
  { label: "My Profile", href: "/profile", icon: "UserRound", roles: ["STUDENT"] },
  { label: "Admin · Students", href: "/admin/students", icon: "UserCheck", roles: ["ADMIN"] },
  { label: "Rectifications", href: "/rectifications", icon: "FileWarning", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Enroll", href: "/enroll", icon: "ClipboardPen", roles: ["STUDENT"] },
  { label: "Terms", href: "/admin/terms", icon: "CalendarDays", roles: ["ADMIN"] },
  { label: "Subjects", href: "/admin/subjects", icon: "BookOpen", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Sections", href: "/admin/sections", icon: "LayoutGrid", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Overrides", href: "/admin/overrides", icon: "SlidersHorizontal", roles: ["ADMIN"] },
  { label: "Reports (HEMIS)", href: "/admin/reports", icon: "BarChart3", roles: ["ADMIN", "REGISTRAR"] },
  { label: "3D ID Generator", href: "/ids/generate", icon: "IdCard", roles: ["ADMIN", "REGISTRAR", "STUDENT"] },
  { label: "ID Templates", href: "/admin/templates", icon: "PanelTop", roles: ["ADMIN"] },
  { label: "ID Batches", href: "/admin/ids/batches", icon: "Printer", roles: ["ADMIN"] },
  { label: "Audit Log", href: "/admin/audit", icon: "ScrollText", roles: ["ADMIN"] },
  { label: "Privacy (DSAR)", href: "/privacy", icon: "Lock", roles: ["ADMIN", "REGISTRAR", "STUDENT"] },
  { label: "Faculty Portal", href: "/faculty", icon: "GraduationCap", roles: ["FACULTY"] },
  { label: "My Sections", href: "/faculty/sections", icon: "Presentation", roles: ["FACULTY"] },
  { label: "Grade Submissions", href: "/admin/grade-submissions", icon: "NotebookPen", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Documents", href: "/admin/documents", icon: "FolderOpen", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Document Requests", href: "/admin/document-requests", icon: "FileSearch", roles: ["ADMIN", "REGISTRAR"] },
  { label: "My Documents", href: "/my-documents", icon: "Folder", roles: ["STUDENT"] },
  { label: "My Degree", href: "/my-degree", icon: "Award", roles: ["STUDENT"] },
  { label: "Clearance", href: "/clearance", icon: "Stamp", roles: ["DEAN", "FINANCE", "LIBRARY"] },
  { label: "Curricula", href: "/admin/curricula", icon: "BookMarked", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Graduations", href: "/admin/graduations", icon: "Medal", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Transfer Credits", href: "/admin/transfer-credits", icon: "Repeat", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Alumni", href: "/admin/alumni", icon: "HeartHandshake", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Finance", href: "/finance", icon: "Wallet", roles: ["FINANCE", "ADMIN", "REGISTRAR"] },
  { label: "My Finances", href: "/my-finances", icon: "Receipt", roles: ["STUDENT"] },
  { label: "Conduct Queue", href: "/conduct", icon: "ShieldAlert", roles: ["DISCIPLINE_OFFICER", "ADMIN", "REGISTRAR"] },
  { label: "Incidents", href: "/conduct/incidents", icon: "AlertTriangle", roles: ["DISCIPLINE_OFFICER", "ADMIN", "REGISTRAR", "FACULTY", "COUNSELOR"] },
  { label: "Counselor Alerts", href: "/counselor", icon: "LifeBuoy", roles: ["COUNSELOR", "ADMIN", "REGISTRAR"] },
  { label: "My Advisees", href: "/faculty/advisories", icon: "UsersRound", roles: ["FACULTY"] },
  { label: "My Attendance", href: "/my-attendance", icon: "CalendarClock", roles: ["STUDENT"] },
  { label: "My Evaluations", href: "/my-evaluations", icon: "Star", roles: ["STUDENT"] },
  { label: "Faculty Evaluations", href: "/admin/evaluations", icon: "ClipboardCheck", roles: ["ADMIN"] },
  { label: "Parent Portal", href: "/parent", icon: "Home", roles: ["PARENT"] },
  { label: "My Portal", href: "/my", icon: "CircleUserRound", roles: ["STUDENT"] },
  { label: "Settings", href: "/my-settings", icon: "Settings", roles: ["STUDENT", "PARENT", "FACULTY"] },
  { label: "Campuses", href: "/admin/campuses", icon: "Building2", roles: ["ADMIN"] },
  { label: "API Clients", href: "/admin/api-clients", icon: "KeyRound", roles: ["ADMIN"] },
  { label: "API Docs", href: "/admin/api-docs", icon: "Code2", roles: ["ADMIN", "REGISTRAR"] },
  { label: "Admissions", href: "/admissions", icon: "DoorOpen", roles: ["ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "ADMIN", "REGISTRAR"] },
  { label: "Admissions · Cycles", href: "/admissions/cycles", icon: "RefreshCw", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Slots", href: "/admissions/slots", icon: "Armchair", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Applications", href: "/admissions/applications", icon: "FileText", roles: ["ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "ADMIN"] },
  { label: "Admissions · Exams", href: "/admissions/exams", icon: "PenLine", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Interviews", href: "/admissions/interviews", icon: "MessagesSquare", roles: ["ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "ADMIN"] },
  { label: "Admissions · Decisions", href: "/admissions/decisions", icon: "CheckCircle2", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Offers", href: "/admissions/offers", icon: "MailOpen", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Waitlist", href: "/admissions/waitlist", icon: "Hourglass", roles: ["ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR"] },
  { label: "Admissions · Conversion", href: "/admissions/conversion", icon: "TrendingUp", roles: ["ADMIN", "ADMISSIONS_OFFICER", "REGISTRAR"] },
  { label: "Admissions · Reports", href: "/admissions/reports", icon: "PieChart", roles: ["ADMIN", "ADMISSIONS_OFFICER", "REGISTRAR"] },
  { label: "QA Dashboard", href: "/qa", icon: "Gauge", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "Accreditation", href: "/admin/accreditation", icon: "Landmark", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "Program Reviews", href: "/qa/program-reviews", icon: "Scroll", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "Curriculum Revisions", href: "/qa/curriculum-revisions", icon: "GitBranch", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "CI Cycles", href: "/qa/ci-cycles", icon: "RefreshCcw", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "Evidence Library", href: "/admin/evidence", icon: "Archive", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Research", href: "/research", icon: "FlaskConical", roles: ["DEPARTMENT_HEAD", "ICT_SENIOR"] },
  { label: "Warehouse Datasets", href: "/research/datasets", icon: "Table", roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Research Queries", href: "/research/queries", icon: "Search", roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Saved Reports", href: "/research/reports", icon: "FileBarChart", roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Executive Dashboard", href: "/executive", icon: "LineChart", roles: ["ADMIN", "INSTITUTIONAL_RESEARCHER"] },
  { label: "Library", href: "/library", icon: "Library", roles: ["LIBRARIAN", "ADMIN", "REGISTRAR"] },
  { label: "Library Catalog", href: "/library/catalog", icon: "BookCopy", roles: ["LIBRARIAN", "ADMIN", "REGISTRAR", "STUDENT", "FACULTY"] },
  { label: "Circulation", href: "/library/circulation", icon: "Repeat2", roles: ["LIBRARIAN", "ADMIN"] },
  { label: "My Library", href: "/my-library", icon: "Bookmark", roles: ["STUDENT", "FACULTY"] },
  { label: "Health Services", href: "/health", icon: "Stethoscope", roles: ["HEALTH_OFFICER", "ADMIN"] },
  { label: "My Health", href: "/my-health", icon: "HeartPulse", roles: ["STUDENT"] },
  { label: "Dormitory", href: "/dormitory", icon: "BedDouble", roles: ["DORM_MANAGER", "ADMIN", "REGISTRAR"] },
  { label: "My Dormitory", href: "/my-dormitory", icon: "BedSingle", roles: ["STUDENT"] },
  { label: "Career Services", href: "/career", icon: "Briefcase", roles: ["CAREER_COUNSELOR", "ADMIN", "REGISTRAR"] },
  { label: "My Career", href: "/my-career", icon: "BriefcaseBusiness", roles: ["STUDENT"] },
  { label: "Student Orgs", href: "/orgs", icon: "Shapes", roles: ["STUDENT_AFFAIRS_COORDINATOR", "ADMIN", "REGISTRAR", "STUDENT", "FACULTY"] },
  { label: "My Orgs", href: "/my-orgs", icon: "Megaphone", roles: ["STUDENT"] },
  { label: "Org Advising", href: "/faculty/advising", icon: "HandMetal", roles: ["FACULTY"] },
  { label: "Athletics", href: "/athletics", icon: "Trophy", roles: ["ATHLETICS_COORDINATOR", "ADMIN", "REGISTRAR"] },
  { label: "My Athletics", href: "/my-athletics", icon: "Dumbbell", roles: ["STUDENT"] },
  { label: "OJT", href: "/ojt", icon: "Factory", roles: ["OJT_COORDINATOR", "ADMIN", "REGISTRAR"] },
  { label: "My OJT", href: "/my-ojt", icon: "Laptop", roles: ["STUDENT"] },
  { label: "OJT Advising", href: "/faculty/ojt-advising", icon: "UserPlus", roles: ["FACULTY"] },
  { label: "Graduate Studies", href: "/grad-studies", icon: "BookOpenCheck", roles: ["GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "ADMIN", "REGISTRAR"] },
  { label: "My Graduate Studies", href: "/my-graduate-studies", icon: "BookOpenText", roles: ["STUDENT"] },
  { label: "Grad Advising", href: "/faculty/grad-advising", icon: "UserCog", roles: ["FACULTY", "THESIS_ADVISOR"] },
  { label: "Credentials", href: "/credentials", icon: "Fingerprint", roles: ["ADMIN", "REGISTRAR"] },
  { label: "My Credentials", href: "/my-credentials", icon: "BadgeCheck", roles: ["STUDENT"] },
  { label: "Employer Portal", href: "/employer", icon: "Building", roles: ["EMPLOYER_PARTNER", "ADMIN", "CAREER_COUNSELOR", "ALUMNI_RELATIONS_OFFICER"] },
  { label: "Alumni Relations", href: "/alumni", icon: "Heart", roles: ["ALUMNI_RELATIONS_OFFICER", "ADMIN", "REGISTRAR"] },
  { label: "LMS Admin", href: "/admin/lms", icon: "MonitorSmartphone", roles: ["LMS_INTEGRATION_ADMIN", "ADMIN"] },
  { label: "Predictive Analytics", href: "/admin/analytics", icon: "Brain", roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "ICT Users", href: "/ict/users", icon: "Monitor", roles: ["SENIOR_ADMIN"] },
  { label: "ICT Colleges & Programs", href: "/ict/colleges", icon: "School", roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "ICT Structure", href: "/ict/structure", icon: "Network", roles: ["SENIOR_ADMIN"] },
  { label: "ICT Appearance", href: "/ict/appearance", icon: "Palette", roles: ["ICT_ADMIN", "ICT_SENIOR", "SENIOR_ADMIN"] },
  { label: "ICT Roles & Approvals", href: "/ict/pending-approvals", icon: "ShieldCheck", roles: ["SENIOR_ADMIN"] },
  { label: "Footprints", href: "/governance/footprints", icon: "Footprints", roles: ["ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD"] },
  { label: "ICT Identity & SSO", href: "/ict/identity-providers", icon: "ScanFace", roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "ICT Federation", href: "/ict/federation", icon: "Globe", roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "ICT Hardware & SIEM", href: "/ict/hardware", icon: "Cpu", roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "Data Catalog", href: "/research/catalog", icon: "Database", roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN"] },
  { label: "CHED Submissions", href: "/admin/ched-submissions", icon: "Send", roles: ["ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR"] },
  { label: "Signature Queue", href: "/signatures/queue", icon: "PenTool", roles: ["ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR"] },
  { label: "Compliance", href: "/compliance", icon: "Scale", roles: ["ADMIN", "ICT_ADMIN", "ICT_SENIOR"] },
  { label: "Security Incidents", href: "/security/incidents", icon: "Bug", roles: ["ADMIN", "ICT_ADMIN", "ICT_SENIOR"] },
  { label: "My Footprint", href: "/my-footprint", icon: "PersonStanding", roles: ["ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_REGISTRAR", "FACULTY", "STUDENT", "OBSERVER", "DEAN", "COUNSELOR"] },
  { label: "Continuing Education", href: "/ce", icon: "Languages", roles: ["CE_ADMINISTRATOR", "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ADMIN"] },
  { label: "My CE / CPD", href: "/my-ce", icon: "Certificate", roles: ["STUDENT"] },
  { label: "ETEEAP", href: "/eteeap/dashboard", icon: "Flag", roles: ["CE_ADMINISTRATOR", "FACULTY", "ADMIN"] },
  { label: "Research Office", href: "/research", icon: "FlaskConical", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
  { label: "Research Grants", href: "/research/grants", icon: "Coins", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
  { label: "Research Projects", href: "/research/projects", icon: "FolderKanban", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
  { label: "IRB Queue", href: "/irb/applications", icon: "FileCheck", roles: ["IRB_CHAIR", "IRB_MEMBER", "RESEARCH_DIRECTOR", "ADMIN"] },
  { label: "My IRB", href: "/my-irb", icon: "ListChecks", roles: ["FACULTY", "STUDENT", "ADMIN"] },
  { label: "Repository Review", href: "/repository/items", icon: "ArchiveRestore", roles: ["REPOSITORY_LIBRARIAN", "RESEARCH_DIRECTOR", "ADMIN"] },
  { label: "My Repository", href: "/my-repository", icon: "LibraryBig", roles: ["FACULTY", "STUDENT", "ADMIN"] },
  { label: "IP Portfolio", href: "/research/ip", icon: "Lightbulb", roles: ["TECHNOLOGY_TRANSFER_OFFICER", "RESEARCH_DIRECTOR", "ADMIN"] },
  { label: "My IP", href: "/my-ip", icon: "Copyright", roles: ["FACULTY", "STUDENT", "ADMIN"] },
  { label: "Extension", href: "/extension", icon: "Sprout", roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD"] },
  { label: "My Extension", href: "/my-extension", icon: "Handshake", roles: ["FACULTY", "ADMIN"] },
  { label: "Knowledge", href: "/knowledge", icon: "Sparkles", roles: ["KNOWLEDGE_MANAGER", "ADMIN", "FACULTY", "STUDENT"] },
  { label: "My Faculty Development", href: "/my-faculty-development", icon: "CircleUser", roles: ["FACULTY", "ADMIN"] },
];

/** Must match the slug generation used to build messages/{en,fil}.json nav keys. */
function navSlug(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export async function AppShell({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  const t = await getTranslations("nav").catch(() => null);
  const tc = await getTranslations("common").catch(() => null);
  const locale = await getLocale().catch(() => "en");
  const items = NAV.filter((item) => item.roles.includes(user.role));
  const campuses = user.role === "ADMIN"
    ? await prisma.institutionCampus.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }).catch(() => [])
    : [];
  const activeCampusId = await getActiveCampus().catch(() => null);
  const appearance = await getAppearanceSettings();
  // Phase 15: department scope badge (e.g. "CEA · MAIN · Registry") for scoped users.
  const scopeBadge = await (async () => {
    try {
      const scopes = await prisma.userDepartmentScope.findMany({
        where: { userId: user.id, isActive: true },
        include: { department: { select: { code: true } }, campus: { select: { code: true } } },
        take: 3,
      }).catch(() => []);
      if (!scopes.length) return null;
      return scopes.map((sc) => `${sc.department.code}${sc.campus ? ` · ${sc.campus.code}` : ""}`).join(" · ") + (user.role === "DEPARTMENT_REGISTRAR" ? " · Registry" : "");
    } catch { return null; }
  })();

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full" style={appearanceCssVars(appearance)}>
        <Sidebar
          style={
            appearance.sidebarBackgroundUrl
              ? {
                  backgroundImage: `linear-gradient(rgba(255,255,255,0.88), rgba(255,255,255,0.88)), url(${appearance.sidebarBackgroundUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center top",
                }
              : undefined
          }
        >
          <SidebarHeader>
            <div className="flex items-center gap-2 font-semibold">
              {appearance.brandFontUrl && appearance.brandFontName && (
                <style>{`@font-face{font-family:'${appearance.brandFontName}';src:url('${appearance.brandFontUrl}') format('${brandFontFormat(appearance)}');font-display:swap}`}</style>
              )}
              {appearance.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={appearance.logoUrl}
                  alt="Institution logo"
                  className="h-9 w-auto max-w-[180px] shrink-0 object-contain group-data-[state=collapsed]:md:h-6"
                />
              ) : (
                <GraduationCap className="size-5 shrink-0" aria-hidden />
              )}
              <span
                className="truncate group-data-[state=collapsed]:md:hidden"
                style={
                  appearance.brandFontName
                    ? { fontFamily: `'${appearance.brandFontName}', var(--font-geist-sans), sans-serif` }
                    : undefined
                }
              >
                {appearance.logoText ?? "University Registrar"}
              </span>
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Registrar</SidebarGroupLabel>
              <SidebarNav items={items.map((item) => {
                const key = item.i18nKey ?? navSlug(item.label);
                return {
                  label: t && t.has(key) ? t(key) : item.label,
                  href: item.href,
                  icon: item.icon,
                };
              })} />
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <p className="text-xs text-sidebar-foreground/70 group-data-[state=collapsed]:md:hidden">
{tc && tc.has("signedInAs") ? tc("signedInAs") : "Signed in as"} {user.role}
            </p>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset
          style={
            appearance.appBackgroundUrl
              ? { backgroundImage: `url(${appearance.appBackgroundUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
              : undefined
          }
        >
          {appearance.appBackgroundUrl && <div aria-hidden className="pointer-events-none absolute inset-0 bg-background/85" />}
          <div className="relative flex min-h-14 items-center gap-1.5 border-b px-3 py-1.5 sm:gap-2 sm:px-4" style={{
            backgroundColor: appearance.headerColor ?? undefined,
            color: appearance.headerForegroundColor ?? undefined,
            backgroundImage: appearance.headerBackgroundUrl
              ? `linear-gradient(rgba(255,255,255,0.82), rgba(255,255,255,0.82)), url(${appearance.headerBackgroundUrl})`
              : undefined,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}>
            <SidebarTrigger />
            <span className="hidden min-w-0 truncate text-sm font-medium sm:block">{tc && tc.has("systemTitle") ? tc("systemTitle") : "Registrar Management System"}</span>
            {scopeBadge && <Badge variant="outline" className="hidden md:inline-flex">{scopeBadge}</Badge>}
            {user.role === "OBSERVER" && <Badge variant="warning" className="hidden md:inline-flex">Read-only observation mode</Badge>}
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <CampusSwitcher campuses={campuses} activeCampusId={activeCampusId} />
              <LocaleSwitcher initialLocale={locale} />
              <GlobalSearch />
              <NotificationBell />
              <UserMenu user={user} labels={{ signOut: tc && tc.has("signOut") ? tc("signOut") : "Sign out", myProfile: tc && tc.has("myProfile") ? tc("myProfile") : "My profile" }} />
            </div>
          </div>
          <div className="relative flex-1 p-4 md:p-6">{children}</div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
