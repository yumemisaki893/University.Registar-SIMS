import Link from "next/link";
import { GraduationCap, IdCard, LayoutDashboard, LayoutTemplate, ListChecks, ShieldCheck, UserRound, Users } from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { GlobalSearch } from "@/components/search/global-search";
import { CampusSwitcher } from "@/components/campus/campus-switcher";
import { LocaleSwitcher } from "@/components/i18n/locale-switcher";
import { getTranslations } from "next-intl/server";
import { getActiveCampus } from "@/lib/campus/scope";
import { prisma } from "@/lib/prisma";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import type { Role } from "@/generated/prisma/client";

type NavItem = { label: string; href: string; icon: typeof Users; roles: Role[]; i18nKey?: string };

/**
 * Role-based navigation (display only — server guards enforce access):
 * - ADMIN:     everything
 * - REGISTRAR: Dashboard + Students (SIS) + Enrollment + ID Generator
 * - STUDENT:   own Profile + ID Generator only
 */
const NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, roles: ["ADMIN", "REGISTRAR"], i18nKey: "dashboard" },
  { label: "Students", href: "/students", icon: Users, roles: ["ADMIN", "REGISTRAR"], i18nKey: "students" },
  { label: "Enrollment", href: "/enrollment", icon: ListChecks, roles: ["ADMIN", "REGISTRAR"], i18nKey: "enrollment" },
  { label: "Templates", href: "/templates", icon: LayoutTemplate, roles: ["ADMIN"] },
  { label: "ID Generator", href: "/id-generator", icon: IdCard, roles: ["ADMIN", "REGISTRAR", "STUDENT"] },
  { label: "My Profile", href: "/profile", icon: UserRound, roles: ["STUDENT"] },
  { label: "Admin · Students", href: "/admin/students", icon: ShieldCheck, roles: ["ADMIN"] },
  { label: "Rectifications", href: "/rectifications", icon: ShieldCheck, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Enroll", href: "/enroll", icon: ListChecks, roles: ["STUDENT"] },
  { label: "Terms", href: "/admin/terms", icon: ShieldCheck, roles: ["ADMIN"] },
  { label: "Subjects", href: "/admin/subjects", icon: LayoutTemplate, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Sections", href: "/admin/sections", icon: Users, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Overrides", href: "/admin/overrides", icon: ShieldCheck, roles: ["ADMIN"] },
  { label: "Reports (HEMIS)", href: "/admin/reports", icon: ListChecks, roles: ["ADMIN", "REGISTRAR"] },
  { label: "ID Generator", href: "/ids/generate", icon: IdCard, roles: ["ADMIN", "REGISTRAR", "STUDENT"] },
  { label: "ID Templates", href: "/admin/templates", icon: LayoutTemplate, roles: ["ADMIN"] },
  { label: "ID Batches", href: "/admin/ids/batches", icon: IdCard, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Audit Log", href: "/admin/audit", icon: ShieldCheck, roles: ["ADMIN"] },
  { label: "Privacy (DSAR)", href: "/privacy", icon: ShieldCheck, roles: ["ADMIN", "REGISTRAR", "STUDENT"] },
  { label: "Faculty Portal", href: "/faculty", icon: GraduationCap, roles: ["FACULTY"] },
  { label: "My Sections", href: "/faculty/sections", icon: Users, roles: ["FACULTY"] },
  { label: "Grade Submissions", href: "/admin/grade-submissions", icon: ListChecks, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Documents", href: "/admin/documents", icon: LayoutTemplate, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Document Requests", href: "/admin/document-requests", icon: ListChecks, roles: ["ADMIN", "REGISTRAR"] },
  { label: "My Documents", href: "/my-documents", icon: IdCard, roles: ["STUDENT"] },
  { label: "My Degree", href: "/my-degree", icon: GraduationCap, roles: ["STUDENT"] },
  { label: "Clearance", href: "/clearance", icon: ShieldCheck, roles: ["DEAN", "FINANCE", "LIBRARY"] },
  { label: "Curricula", href: "/admin/curricula", icon: LayoutTemplate, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Graduations", href: "/admin/graduations", icon: GraduationCap, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Transfer Credits", href: "/admin/transfer-credits", icon: ListChecks, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Alumni", href: "/admin/alumni", icon: Users, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Finance", href: "/finance", icon: ListChecks, roles: ["FINANCE", "ADMIN", "REGISTRAR"] },
  { label: "My Finances", href: "/my-finances", icon: ListChecks, roles: ["STUDENT"] },
  { label: "Conduct Queue", href: "/conduct", icon: ShieldCheck, roles: ["DISCIPLINE_OFFICER", "ADMIN", "REGISTRAR"] },
  { label: "Incidents", href: "/conduct/incidents", icon: ListChecks, roles: ["DISCIPLINE_OFFICER", "ADMIN", "REGISTRAR", "FACULTY", "COUNSELOR"] },
  { label: "Counselor Alerts", href: "/counselor", icon: UserRound, roles: ["COUNSELOR", "ADMIN", "REGISTRAR"] },
  { label: "My Advisees", href: "/faculty/advisories", icon: Users, roles: ["FACULTY"] },
  { label: "My Attendance", href: "/my-attendance", icon: ListChecks, roles: ["STUDENT"] },
  { label: "My Evaluations", href: "/my-evaluations", icon: LayoutTemplate, roles: ["STUDENT"] },
  { label: "Faculty Evaluations", href: "/admin/evaluations", icon: ShieldCheck, roles: ["ADMIN"] },
  { label: "Parent Portal", href: "/parent", icon: UserRound, roles: ["PARENT"] },
  { label: "My Portal", href: "/my", icon: LayoutDashboard, roles: ["STUDENT"] },
  { label: "Settings", href: "/my-settings", icon: UserRound, roles: ["STUDENT", "PARENT", "FACULTY"] },
  { label: "Campuses", href: "/admin/campuses", icon: LayoutTemplate, roles: ["ADMIN"] },
  { label: "API Clients", href: "/admin/api-clients", icon: ShieldCheck, roles: ["ADMIN"] },
  { label: "API Docs", href: "/admin/api-docs", icon: ListChecks, roles: ["ADMIN", "REGISTRAR"] },
  { label: "Admissions", href: "/admissions", icon: GraduationCap, roles: ["ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "ADMIN", "REGISTRAR"] },
  { label: "Admissions · Cycles", href: "/admissions/cycles", icon: LayoutTemplate, roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Slots", href: "/admissions/slots", icon: ListChecks, roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Applications", href: "/admissions/applications", icon: Users, roles: ["ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "ADMIN", "REGISTRAR"] },
  { label: "Admissions · Exams", href: "/admissions/exams", icon: ShieldCheck, roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Interviews", href: "/admissions/interviews", icon: UserRound, roles: ["ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "ADMIN"] },
  { label: "Admissions · Decisions", href: "/admissions/decisions", icon: ShieldCheck, roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Offers", href: "/admissions/offers", icon: IdCard, roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
  { label: "Admissions · Waitlist", href: "/admissions/waitlist", icon: ListChecks, roles: ["ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR"] },
  { label: "Admissions · Conversion", href: "/admissions/conversion", icon: UserRound, roles: ["ADMIN", "ADMISSIONS_OFFICER", "REGISTRAR"] },
  { label: "Admissions · Reports", href: "/admissions/reports", icon: LayoutDashboard, roles: ["ADMIN", "ADMISSIONS_OFFICER", "REGISTRAR"] },
  { label: "QA Dashboard", href: "/qa", icon: ShieldCheck, roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "Accreditation", href: "/admin/accreditation", icon: GraduationCap, roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "Program Reviews", href: "/qa/program-reviews", icon: ListChecks, roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "Curriculum Revisions", href: "/qa/curriculum-revisions", icon: LayoutTemplate, roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "CI Cycles", href: "/qa/ci-cycles", icon: LayoutDashboard, roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { label: "Evidence Library", href: "/admin/evidence", icon: IdCard, roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Research", href: "/research", icon: LayoutDashboard, roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Warehouse Datasets", href: "/research/datasets", icon: ListChecks, roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Research Queries", href: "/research/queries", icon: ShieldCheck, roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Saved Reports", href: "/research/reports", icon: LayoutTemplate, roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "Executive Dashboard", href: "/executive", icon: LayoutDashboard, roles: ["ADMIN", "INSTITUTIONAL_RESEARCHER"] },
  { label: "Library", href: "/library", icon: LayoutTemplate, roles: ["LIBRARIAN", "ADMIN", "REGISTRAR"] },
  { label: "Library Catalog", href: "/library/catalog", icon: ListChecks, roles: ["LIBRARIAN", "ADMIN", "REGISTRAR", "STUDENT", "FACULTY"] },
  { label: "Circulation", href: "/library/circulation", icon: IdCard, roles: ["LIBRARIAN", "ADMIN"] },
  { label: "My Library", href: "/my-library", icon: LayoutTemplate, roles: ["STUDENT", "FACULTY"] },
  { label: "Health Services", href: "/health", icon: ShieldCheck, roles: ["HEALTH_OFFICER", "ADMIN"] },
  { label: "My Health", href: "/my-health", icon: UserRound, roles: ["STUDENT"] },
  { label: "Dormitory", href: "/dormitory", icon: LayoutDashboard, roles: ["DORM_MANAGER", "ADMIN", "REGISTRAR"] },
  { label: "My Dormitory", href: "/my-dormitory", icon: UserRound, roles: ["STUDENT"] },
  { label: "Career Services", href: "/career", icon: GraduationCap, roles: ["CAREER_COUNSELOR", "ADMIN", "REGISTRAR"] },
  { label: "My Career", href: "/my-career", icon: UserRound, roles: ["STUDENT"] },
  { label: "Student Orgs", href: "/orgs", icon: Users, roles: ["STUDENT_AFFAIRS_COORDINATOR", "ADMIN", "REGISTRAR", "STUDENT", "FACULTY"] },
  { label: "My Orgs", href: "/my-orgs", icon: Users, roles: ["STUDENT"] },
  { label: "Org Advising", href: "/faculty/advising", icon: UserRound, roles: ["FACULTY"] },
  { label: "Athletics", href: "/athletics", icon: LayoutDashboard, roles: ["ATHLETICS_COORDINATOR", "ADMIN", "REGISTRAR"] },
  { label: "My Athletics", href: "/my-athletics", icon: UserRound, roles: ["STUDENT"] },
  { label: "OJT", href: "/ojt", icon: GraduationCap, roles: ["OJT_COORDINATOR", "ADMIN", "REGISTRAR"] },
  { label: "My OJT", href: "/my-ojt", icon: UserRound, roles: ["STUDENT"] },
  { label: "OJT Advising", href: "/faculty/ojt-advising", icon: Users, roles: ["FACULTY"] },
  { label: "Graduate Studies", href: "/grad-studies", icon: GraduationCap, roles: ["GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "ADMIN", "REGISTRAR"] },
  { label: "My Graduate Studies", href: "/my-graduate-studies", icon: UserRound, roles: ["STUDENT"] },
  { label: "Grad Advising", href: "/faculty/grad-advising", icon: Users, roles: ["FACULTY", "THESIS_ADVISOR"] },
  { label: "Credentials", href: "/credentials", icon: ShieldCheck, roles: ["ADMIN", "REGISTRAR"] },
  { label: "My Credentials", href: "/my-credentials", icon: IdCard, roles: ["STUDENT"] },
  { label: "Employer Portal", href: "/employer", icon: LayoutDashboard, roles: ["EMPLOYER_PARTNER", "ADMIN", "CAREER_COUNSELOR", "ALUMNI_RELATIONS_OFFICER"] },
  { label: "Alumni Relations", href: "/alumni", icon: Users, roles: ["ALUMNI_RELATIONS_OFFICER", "ADMIN", "REGISTRAR"] },
  { label: "LMS Admin", href: "/admin/lms", icon: LayoutTemplate, roles: ["LMS_INTEGRATION_ADMIN", "ADMIN"] },
  { label: "Predictive Analytics", href: "/admin/analytics", icon: LayoutDashboard, roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN"] },
  { label: "ICT Users", href: "/ict/users", icon: Users, roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "ICT Colleges & Programs", href: "/ict/colleges", icon: GraduationCap, roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "ICT Roles & Approvals", href: "/ict/pending-approvals", icon: ShieldCheck, roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "Footprints", href: "/governance/footprints", icon: LayoutDashboard, roles: ["ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD"] },
  { label: "ICT Identity & SSO", href: "/ict/identity-providers", icon: ShieldCheck, roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "ICT Federation", href: "/ict/federation", icon: LayoutDashboard, roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "ICT Hardware & SIEM", href: "/ict/hardware", icon: LayoutTemplate, roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"] },
  { label: "Data Catalog", href: "/research/catalog", icon: LayoutDashboard, roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN"] },
  { label: "CHED Submissions", href: "/admin/ched-submissions", icon: ShieldCheck, roles: ["ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR"] },
  { label: "Signature Queue", href: "/signatures/queue", icon: IdCard, roles: ["ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR"] },
  { label: "Compliance", href: "/compliance", icon: ShieldCheck, roles: ["ADMIN", "ICT_ADMIN", "ICT_SENIOR"] },
  { label: "Security Incidents", href: "/security/incidents", icon: ShieldCheck, roles: ["ADMIN", "ICT_ADMIN", "ICT_SENIOR"] },
  { label: "My Footprint", href: "/my-footprint", icon: IdCard, roles: ["ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_REGISTRAR", "FACULTY", "STUDENT", "OBSERVER", "DEAN", "COUNSELOR"] },
  { label: "Continuing Education", href: "/ce", icon: GraduationCap, roles: ["CE_ADMINISTRATOR", "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ADMIN"] },
  { label: "My CE / CPD", href: "/my-ce", icon: IdCard, roles: ["STUDENT"] },
  { label: "ETEEAP", href: "/eteeap/dashboard", icon: ShieldCheck, roles: ["CE_ADMINISTRATOR", "FACULTY", "ADMIN"] },
  { label: "Research Office", href: "/research", icon: LayoutDashboard, roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
  { label: "Research Grants", href: "/research/grants", icon: ListChecks, roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
  { label: "Research Projects", href: "/research/projects", icon: LayoutTemplate, roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
  { label: "IRB Queue", href: "/irb/applications", icon: ShieldCheck, roles: ["IRB_CHAIR", "IRB_MEMBER", "RESEARCH_DIRECTOR", "ADMIN"] },
  { label: "My IRB", href: "/my-irb", icon: UserRound, roles: ["FACULTY", "STUDENT", "ADMIN"] },
  { label: "Repository Review", href: "/repository/items", icon: ListChecks, roles: ["REPOSITORY_LIBRARIAN", "RESEARCH_DIRECTOR", "ADMIN"] },
  { label: "My Repository", href: "/my-repository", icon: IdCard, roles: ["FACULTY", "STUDENT", "ADMIN"] },
  { label: "IP Portfolio", href: "/research/ip", icon: ShieldCheck, roles: ["TECHNOLOGY_TRANSFER_OFFICER", "RESEARCH_DIRECTOR", "ADMIN"] },
  { label: "My IP", href: "/my-ip", icon: IdCard, roles: ["FACULTY", "STUDENT", "ADMIN"] },
  { label: "Extension", href: "/extension", icon: GraduationCap, roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD"] },
  { label: "My Extension", href: "/my-extension", icon: UserRound, roles: ["FACULTY", "ADMIN"] },
  { label: "Knowledge", href: "/knowledge", icon: LayoutTemplate, roles: ["KNOWLEDGE_MANAGER", "ADMIN", "FACULTY", "STUDENT"] },
  { label: "My Faculty Development", href: "/my-faculty-development", icon: UserRound, roles: ["FACULTY", "ADMIN"] },
];

export async function AppShell({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  const t = await getTranslations("nav").catch(() => null);
  const items = NAV.filter((item) => item.roles.includes(user.role));
  const campuses = user.role === "ADMIN"
    ? await prisma.institutionCampus.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }).catch(() => [])
    : [];
  const activeCampusId = await getActiveCampus().catch(() => null);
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
      <div className="flex min-h-screen w-full">
        <Sidebar>
          <SidebarHeader>
            <div className="flex items-center gap-2 font-semibold">
              <GraduationCap className="size-5" aria-hidden />
              <span>University Registrar</span>
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Registrar</SidebarGroupLabel>
              <SidebarMenu>
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={`${item.href}::${item.label}`}>
                      <SidebarMenuButton asChild>
                        <Link href={item.href}>
                          <Icon aria-hidden /> {item.i18nKey && t ? t(item.i18nKey) : item.label}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <p className="text-xs text-sidebar-foreground/70">
              Signed in as {user.role}
            </p>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex h-14 items-center gap-2 border-b px-4">
            <SidebarTrigger />
            <span className="text-sm font-medium">Registrar Management System</span>
            {scopeBadge && <span className="rounded border px-2 py-0.5 text-xs text-muted-foreground">{scopeBadge}</span>}
            {user.role === "OBSERVER" && <span className="rounded border border-amber-400 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300">Read-only observation mode</span>}
            <div className="ml-auto flex items-center gap-2">
              <CampusSwitcher campuses={campuses} activeCampusId={activeCampusId} />
              <LocaleSwitcher />
              <GlobalSearch />
              <NotificationBell />
              <UserMenu user={user} />
            </div>
          </header>
          <div className="flex-1 p-4 md:p-6">{children}</div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
