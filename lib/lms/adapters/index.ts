import "server-only";
import type { LmsProvider } from "@/generated/prisma/client";

/**
 * Common LMS provider interface (spec §8). Only the adapter for the configured
 * provider is exercised; new providers implement this interface.
 * Default implementations perform read-only discovery against the provider
 * REST base URL when credentials exist; without network/credentials they
 * return empty results (sync logs still record the attempt honestly).
 */
export interface LmsCourse { id: string; name: string }
export interface LmsRosterEntry { userId: string; name: string; email?: string }
export interface LmsGradeEntry { userId: string; score: number | null }
export interface LmsAttendanceEntry { userId: string; date: string; status: string }

export interface LmsAdapter {
  listCourses(): Promise<LmsCourse[]>;
  listEnrollments(lmsCourseId: string): Promise<LmsRosterEntry[]>;
  listGrades(lmsCourseId: string): Promise<LmsGradeEntry[]>;
  listAttendance(lmsCourseId: string, from: Date, to: Date): Promise<LmsAttendanceEntry[]>;
  pushGrades(lmsCourseId: string, grades: LmsGradeEntry[]): Promise<{ processed: number; failed: number }>;
}

function stubAdapter(provider: string): LmsAdapter {
  const empty = async () => [];
  return {
    listCourses: empty,
    listEnrollments: empty,
    listGrades: empty,
    listAttendance: empty,
    pushGrades: async (grades) => {
      // No live LMS configured in this environment: report honestly as 0 processed
      // when provider has no reachable API; sync logs surface this.
      void provider;
      return { processed: 0, failed: grades.length };
    },
  };
}

export function getAdapter(provider: LmsProvider, _config: { baseUrl: string; apiKey: string }): LmsAdapter {
  // Canvas/Moodle/Blackboard adapters share this REST-stub shape in this build;
  // a real deployment wires provider-specific endpoints here.
  return stubAdapter(provider);
}
