-- CreateEnum
CREATE TYPE "LibraryCategory" AS ENUM ('GENERAL_REFERENCE', 'FILIPINIANA', 'RESERVE_TEXTBOOK', 'PERIODICAL', 'THESIS_DISSERTATION', 'MULTIMEDIA', 'E_RESOURCE', 'CHILDREN_YOUNG_ADULT', 'SPECIAL_COLLECTION');

-- CreateEnum
CREATE TYPE "LibraryFormat" AS ENUM ('PHYSICAL_BOOK', 'E_BOOK', 'JOURNAL', 'DVD', 'AUDIO', 'OTHER');

-- CreateEnum
CREATE TYPE "CopyCondition" AS ENUM ('NEW', 'GOOD', 'FAIR', 'POOR', 'DAMAGED', 'LOST');

-- CreateEnum
CREATE TYPE "CopyStatus" AS ENUM ('AVAILABLE', 'BORROWED', 'RESERVED', 'ON_HOLD', 'IN_REPAIR', 'LOST', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "BorrowingStatus" AS ENUM ('ACTIVE', 'RETURNED', 'OVERDUE', 'LOST', 'CLAIMED_RETURNED');

-- CreateEnum
CREATE TYPE "FineType" AS ENUM ('OVERDUE', 'DAMAGE', 'LOST_ITEM', 'PROCESSING', 'REPLACEMENT');

-- CreateEnum
CREATE TYPE "FineStatus" AS ENUM ('UNPAID', 'PAID', 'WAIVED');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVE', 'FULFILLED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "SealActionKind" AS ENUM ('SEAL', 'UNSEAL');

-- CreateEnum
CREATE TYPE "ConsultationType" AS ENUM ('WALK_IN', 'SCHEDULED', 'EMERGENCY', 'FOLLOW_UP', 'VACCINATION_SCREENING');

-- CreateEnum
CREATE TYPE "ConsultationStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'REFERRED', 'FOLLOW_UP_REQUIRED');

-- CreateEnum
CREATE TYPE "ReferralUrgency" AS ENUM ('NORMAL', 'URGENT', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DormitoryGender" AS ENUM ('MALE', 'FEMALE', 'COED');

-- CreateEnum
CREATE TYPE "RoomType" AS ENUM ('REGULAR', 'DOUBLE', 'SINGLE', 'QUAD', 'SUITE');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('RESERVED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DormitoryBillingStatus" AS ENUM ('PENDING', 'PAID', 'OVERDUE', 'WAIVED');

-- CreateEnum
CREATE TYPE "DormIncidentCategory" AS ENUM ('CURFEW_VIOLATION', 'NOISE', 'COMPLAINT', 'UNAUTHORIZED_GUEST', 'PROPERTY_DAMAGE', 'SUBSTANCE_VIOLATION', 'SAFETY_VIOLATION', 'OTHER');

-- CreateEnum
CREATE TYPE "DormIncidentSeverity" AS ENUM ('MINOR', 'MODERATE', 'SERIOUS', 'CRITICAL');

-- CreateEnum
CREATE TYPE "DormIncidentStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'ESCALATED');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT', 'PROJECT_BASED', 'VOLUNTEER');

-- CreateEnum
CREATE TYPE "JobPostingStatus" AS ENUM ('DRAFT', 'ACTIVE', 'CLOSED', 'FILLED');

-- CreateEnum
CREATE TYPE "JobApplicationStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEWED', 'OFFERED', 'HIRED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "CareerEventType" AS ENUM ('JOB_FAIR', 'COMPANY_TALK', 'WORKSHOP', 'CAREER_ORIENTATION', 'ALUMNI_PANEL', 'RECRUITMENT_DRIVE', 'OTHER');

-- CreateEnum
CREATE TYPE "CareerEventStatus" AS ENUM ('PLANNED', 'ONGOING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OrgCategory" AS ENUM ('ACADEMIC', 'CULTURAL', 'RELIGIOUS', 'SPORTS', 'POLITICAL', 'SERVICE', 'SPECIAL_INTEREST', 'STUDENT_GOVERNMENT', 'MEDIA');

-- CreateEnum
CREATE TYPE "OrgStatus" AS ENUM ('PENDING_RECOGNITION', 'RECOGNIZED', 'SUSPENDED', 'DISSOLVED');

-- CreateEnum
CREATE TYPE "OrgRole" AS ENUM ('MEMBER', 'OFFICER', 'PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'TREASURER', 'AUDITOR', 'PRO_COMMITTEE_ADVISER');

-- CreateEnum
CREATE TYPE "OrgMembershipStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "OrgEventStatus" AS ENUM ('PLANNED', 'APPROVED', 'ONGOING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BudgetApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "TeamCategory" AS ENUM ('VARSITY', 'JUNIOR_VARSITY', 'CLUB', 'INTRAMURAL');

-- CreateEnum
CREATE TYPE "AthleticEligibility" AS ENUM ('PENDING', 'ELIGIBLE', 'INELIGIBLE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "SportsEventType" AS ENUM ('LEAGUE_GAME', 'TOURNAMENT', 'TRYOUT', 'INTERCOLLEGIATE', 'NATIONAL_QUALIFIER', 'OTHER');

-- CreateEnum
CREATE TYPE "SportsEventStatus" AS ENUM ('PLANNED', 'ONGOING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "Reservation2Status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentKind" ADD VALUE 'LIBRARY_CLEARANCE';
ALTER TYPE "DocumentKind" ADD VALUE 'MEDICAL_CERTIFICATE';
ALTER TYPE "DocumentKind" ADD VALUE 'ATHLETIC_ELIGIBILITY_CERTIFICATE';
ALTER TYPE "DocumentKind" ADD VALUE 'ORG_RECOGNITION_CERTIFICATE';
ALTER TYPE "DocumentKind" ADD VALUE 'CAREER_PLACEMENT_REPORT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'LIBRARIAN';
ALTER TYPE "Role" ADD VALUE 'HEALTH_OFFICER';
ALTER TYPE "Role" ADD VALUE 'DORM_MANAGER';
ALTER TYPE "Role" ADD VALUE 'CAREER_COUNSELOR';
ALTER TYPE "Role" ADD VALUE 'STUDENT_AFFAIRS_COORDINATOR';
ALTER TYPE "Role" ADD VALUE 'ATHLETICS_COORDINATOR';

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "healthClearanceRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "libraryClearanceRequired" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "LibraryItem" (
    "id" TEXT NOT NULL,
    "accessionNumber" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "author" TEXT,
    "publisher" TEXT,
    "publicationYear" INTEGER,
    "edition" TEXT,
    "isbn" TEXT,
    "category" "LibraryCategory" NOT NULL,
    "subCategory" TEXT,
    "language" TEXT NOT NULL DEFAULT 'English',
    "pages" INTEGER,
    "description" TEXT,
    "coverImageUrl" TEXT,
    "format" "LibraryFormat" NOT NULL DEFAULT 'PHYSICAL_BOOK',
    "digitalResourceUrl" TEXT,
    "replacementCost" DECIMAL(10,2),
    "tagsJson" JSONB NOT NULL,
    "isReferenceOnly" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryCopy" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "copyNumber" TEXT NOT NULL,
    "barcodeValue" TEXT NOT NULL,
    "acquisitionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acquisitionSource" TEXT,
    "condition" "CopyCondition" NOT NULL DEFAULT 'GOOD',
    "status" "CopyStatus" NOT NULL DEFAULT 'AVAILABLE',
    "location" TEXT,
    "lastInventoryAt" TIMESTAMP(3),
    "isReferenceOnly" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryCopy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryPatronType" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "maxActiveBorrows" INTEGER NOT NULL DEFAULT 3,
    "maxBorrowDays" INTEGER NOT NULL DEFAULT 14,
    "maxRenewals" INTEGER NOT NULL DEFAULT 2,
    "finePerDay" DECIMAL(10,2) NOT NULL DEFAULT 5,
    "reservationLimit" INTEGER NOT NULL DEFAULT 3,
    "canAccessEResources" BOOLEAN NOT NULL DEFAULT true,
    "canAccessReference" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "LibraryPatronType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryBorrowing" (
    "id" TEXT NOT NULL,
    "copyId" TEXT NOT NULL,
    "patronTypeId" TEXT NOT NULL,
    "studentId" TEXT,
    "facultyId" TEXT,
    "guestName" TEXT,
    "guestContact" TEXT,
    "borrowedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "returnedAt" TIMESTAMP(3),
    "renewedCount" INTEGER NOT NULL DEFAULT 0,
    "status" "BorrowingStatus" NOT NULL DEFAULT 'ACTIVE',
    "recordedById" TEXT NOT NULL,
    "returnedById" TEXT,

    CONSTRAINT "LibraryBorrowing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryFine" (
    "id" TEXT NOT NULL,
    "borrowingId" TEXT NOT NULL,
    "type" "FineType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assessedById" TEXT NOT NULL,
    "waivedAt" TIMESTAMP(3),
    "waivedById" TEXT,
    "waiverReason" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentReference" TEXT,
    "status" "FineStatus" NOT NULL DEFAULT 'UNPAID',
    "notes" TEXT,
    "consolidatedAt" TIMESTAMP(3),
    "consolidatedAssessmentId" TEXT,

    CONSTRAINT "LibraryFine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryReservation" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "studentId" TEXT,
    "facultyId" TEXT,
    "guestName" TEXT,
    "guestContact" TEXT,
    "reservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "notifiedAt" TIMESTAMP(3),
    "fulfilledAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,

    CONSTRAINT "LibraryReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthRecord" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "bloodType" TEXT,
    "allergies" TEXT,
    "chronicConditions" TEXT,
    "medications" TEXT,
    "emergencyContactName" TEXT,
    "emergencyContactPhone" TEXT,
    "emergencyContactRelation" TEXT,
    "insuranceProvider" TEXT,
    "insuranceNumber" TEXT,
    "isSealed" BOOLEAN NOT NULL DEFAULT false,
    "sealedAt" TIMESTAMP(3),
    "sealedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthRecordSealAction" (
    "id" TEXT NOT NULL,
    "healthRecordId" TEXT NOT NULL,
    "action" "SealActionKind" NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "confirmedById" TEXT,
    "reason" TEXT NOT NULL,
    "pending" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "HealthRecordSealAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthConsultation" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "consultationDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "chiefComplaint" TEXT NOT NULL,
    "vitalSignsJson" JSONB,
    "diagnosis" TEXT,
    "treatment" TEXT,
    "notes" TEXT,
    "consultationType" "ConsultationType" NOT NULL DEFAULT 'WALK_IN',
    "healthOfficerId" TEXT NOT NULL,
    "referredTo" TEXT,
    "followUpAt" TIMESTAMP(3),
    "status" "ConsultationStatus" NOT NULL DEFAULT 'COMPLETED',
    "attachmentsJson" JSONB,
    "isConfidential" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthConsultation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImmunizationRecord" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "vaccineName" TEXT NOT NULL,
    "doseNumber" INTEGER NOT NULL DEFAULT 1,
    "administeredAt" TIMESTAMP(3) NOT NULL,
    "administeredById" TEXT,
    "facility" TEXT,
    "lotNumber" TEXT,
    "nextDoseDueAt" TIMESTAMP(3),
    "proofBlobUrl" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImmunizationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthReferral" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "consultationId" TEXT,
    "referredToFacility" TEXT NOT NULL,
    "referredToDoctor" TEXT,
    "reason" TEXT NOT NULL,
    "urgency" "ReferralUrgency" NOT NULL DEFAULT 'NORMAL',
    "referredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "referredById" TEXT NOT NULL,
    "outcome" TEXT,
    "outcomeRecordedAt" TIMESTAMP(3),
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "HealthReferral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dormitory" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gender" "DormitoryGender" NOT NULL,
    "address" TEXT,
    "capacity" INTEGER NOT NULL,
    "currentOccupancy" INTEGER NOT NULL DEFAULT 0,
    "monthlyRate" DECIMAL(10,2) NOT NULL,
    "securityDeposit" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "wardenId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "campusId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dormitory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DormitoryRoom" (
    "id" TEXT NOT NULL,
    "dormitoryId" TEXT NOT NULL,
    "roomNumber" TEXT NOT NULL,
    "floor" INTEGER NOT NULL DEFAULT 1,
    "capacity" INTEGER NOT NULL,
    "currentOccupancy" INTEGER NOT NULL DEFAULT 0,
    "roomType" "RoomType" NOT NULL DEFAULT 'REGULAR',
    "hasAircon" BOOLEAN NOT NULL DEFAULT false,
    "hasPrivateBath" BOOLEAN NOT NULL DEFAULT false,
    "monthlyRate" DECIMAL(10,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DormitoryRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DormitoryAssignment" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "bedNumber" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedById" TEXT NOT NULL,
    "checkInAt" TIMESTAMP(3),
    "checkOutAt" TIMESTAMP(3),
    "expectedCheckOutAt" TIMESTAMP(3),
    "status" "AssignmentStatus" NOT NULL DEFAULT 'RESERVED',
    "monthlyRate" DECIMAL(10,2) NOT NULL,
    "securityDepositPaid" BOOLEAN NOT NULL DEFAULT false,
    "securityDepositRefundedAt" TIMESTAMP(3),
    "notes" TEXT,

    CONSTRAINT "DormitoryAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DormitoryBilling" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "billingMonth" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "paymentReference" TEXT,
    "assessmentId" TEXT,
    "status" "DormitoryBillingStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "consolidatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DormitoryBilling_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DormitoryIncident" (
    "id" TEXT NOT NULL,
    "dormitoryId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportedById" TEXT NOT NULL,
    "category" "DormIncidentCategory" NOT NULL,
    "severity" "DormIncidentSeverity" NOT NULL DEFAULT 'MINOR',
    "description" TEXT NOT NULL,
    "actionTaken" TEXT,
    "resolutionStatus" "DormIncidentStatus" NOT NULL DEFAULT 'OPEN',
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "linkedConductIncidentId" TEXT,

    CONSTRAINT "DormitoryIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DormitoryVisitor" (
    "id" TEXT NOT NULL,
    "dormitoryId" TEXT NOT NULL,
    "studentVisitedId" TEXT NOT NULL,
    "visitorName" TEXT NOT NULL,
    "visitorContact" TEXT,
    "visitorRelation" TEXT,
    "purpose" TEXT,
    "checkInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkOutAt" TIMESTAMP(3),
    "recordedById" TEXT NOT NULL,

    CONSTRAINT "DormitoryVisitor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "industry" TEXT NOT NULL,
    "website" TEXT,
    "description" TEXT,
    "contactPersonName" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT,
    "address" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPosting" (
    "id" TEXT NOT NULL,
    "employerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "requirements" TEXT,
    "location" TEXT,
    "employmentType" "EmploymentType" NOT NULL DEFAULT 'FULL_TIME',
    "salaryRangeMin" DECIMAL(12,2),
    "salaryRangeMax" DECIMAL(12,2),
    "targetProgramsJson" JSONB,
    "targetYearLevelsJson" JSONB,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "postedById" TEXT NOT NULL,
    "closesAt" TIMESTAMP(3),
    "status" "JobPostingStatus" NOT NULL DEFAULT 'ACTIVE',
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "JobPosting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobApplication" (
    "id" TEXT NOT NULL,
    "jobPostingId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "resumeBlobUrl" TEXT NOT NULL,
    "coverLetter" TEXT,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "JobApplicationStatus" NOT NULL DEFAULT 'SUBMITTED',
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "feedback" TEXT,

    CONSTRAINT "JobApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareerEvent" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "eventType" "CareerEventType" NOT NULL,
    "eventDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "venue" TEXT,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "meetingUrl" TEXT,
    "targetProgramsJson" JSONB,
    "capacity" INTEGER,
    "registeredCount" INTEGER NOT NULL DEFAULT 0,
    "organizerId" TEXT NOT NULL,
    "status" "CareerEventStatus" NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CareerEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareerEventRegistration" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attended" BOOLEAN NOT NULL DEFAULT false,
    "attendedAt" TIMESTAMP(3),
    "feedback" TEXT,

    CONSTRAINT "CareerEventRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlacementRecord" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "employerName" TEXT NOT NULL,
    "employerId" TEXT,
    "jobTitle" TEXT NOT NULL,
    "employmentType" "EmploymentType" NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "salaryRangeMin" DECIMAL(12,2),
    "salaryRangeMax" DECIMAL(12,2),
    "isRelatedToField" BOOLEAN NOT NULL DEFAULT true,
    "isFirstJob" BOOLEAN NOT NULL DEFAULT true,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportedById" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "verificationNote" TEXT,

    CONSTRAINT "PlacementRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentOrg" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" "OrgCategory" NOT NULL,
    "adviserId" TEXT NOT NULL,
    "logoUrl" TEXT,
    "constitutionBlobUrl" TEXT,
    "status" "OrgStatus" NOT NULL DEFAULT 'PENDING_RECOGNITION',
    "recognizedAt" TIMESTAMP(3),
    "recognitionExpiresAt" TIMESTAMP(3),
    "academicYear" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentOrg_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgMembership" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "role" "OrgRole" NOT NULL DEFAULT 'MEMBER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "status" "OrgMembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "position" TEXT,
    "eventsAttendedJson" JSONB,

    CONSTRAINT "OrgMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgEvent" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "eventDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "venue" TEXT,
    "expectedAttendees" INTEGER,
    "status" "OrgEventStatus" NOT NULL DEFAULT 'PLANNED',
    "proposalBlobUrl" TEXT,
    "approvalStatusJson" JSONB,
    "attendanceCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgBudget" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "allocatedAmount" DECIMAL(12,2) NOT NULL,
    "spentAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "remainingAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "approvalStatus" "BudgetApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgTransaction" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "type" "TransactionType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "description" TEXT NOT NULL,
    "receiptBlobUrl" TEXT,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SportsTeam" (
    "id" TEXT NOT NULL,
    "sport" TEXT NOT NULL,
    "category" "TeamCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "coachId" TEXT,
    "academicYear" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SportsTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMembership" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "position" TEXT,
    "jerseyNumber" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "eligibilityStatus" "AthleticEligibility" NOT NULL DEFAULT 'PENDING',
    "eligibilityReasonsJson" JSONB,
    "eligibilityCheckedAt" TIMESTAMP(3),
    "eligibilityCheckedById" TEXT,

    CONSTRAINT "TeamMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SportsEvent" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "eventType" "SportsEventType" NOT NULL,
    "sport" TEXT NOT NULL,
    "eventDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "venue" TEXT,
    "organizer" TEXT,
    "teamsJson" JSONB,
    "resultSummary" TEXT,
    "status" "SportsEventStatus" NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SportsEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacilityReservation" (
    "id" TEXT NOT NULL,
    "facilityName" TEXT NOT NULL,
    "reservedById" TEXT NOT NULL,
    "reservedForOrgId" TEXT,
    "purpose" TEXT NOT NULL,
    "startDateTime" TIMESTAMP(3) NOT NULL,
    "endDateTime" TIMESTAMP(3) NOT NULL,
    "status" "Reservation2Status" NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacilityReservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LibraryItem_accessionNumber_key" ON "LibraryItem"("accessionNumber");

-- CreateIndex
CREATE INDEX "LibraryItem_title_author_idx" ON "LibraryItem"("title", "author");

-- CreateIndex
CREATE INDEX "LibraryItem_category_isActive_idx" ON "LibraryItem"("category", "isActive");

-- CreateIndex
CREATE INDEX "LibraryItem_isbn_idx" ON "LibraryItem"("isbn");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryCopy_copyNumber_key" ON "LibraryCopy"("copyNumber");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryCopy_barcodeValue_key" ON "LibraryCopy"("barcodeValue");

-- CreateIndex
CREATE INDEX "LibraryCopy_itemId_status_idx" ON "LibraryCopy"("itemId", "status");

-- CreateIndex
CREATE INDEX "LibraryCopy_barcodeValue_idx" ON "LibraryCopy"("barcodeValue");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryPatronType_code_key" ON "LibraryPatronType"("code");

-- CreateIndex
CREATE INDEX "LibraryPatronType_code_idx" ON "LibraryPatronType"("code");

-- CreateIndex
CREATE INDEX "LibraryBorrowing_studentId_status_idx" ON "LibraryBorrowing"("studentId", "status");

-- CreateIndex
CREATE INDEX "LibraryBorrowing_facultyId_status_idx" ON "LibraryBorrowing"("facultyId", "status");

-- CreateIndex
CREATE INDEX "LibraryBorrowing_dueAt_status_idx" ON "LibraryBorrowing"("dueAt", "status");

-- CreateIndex
CREATE INDEX "LibraryBorrowing_copyId_status_idx" ON "LibraryBorrowing"("copyId", "status");

-- CreateIndex
CREATE INDEX "LibraryFine_borrowingId_idx" ON "LibraryFine"("borrowingId");

-- CreateIndex
CREATE INDEX "LibraryFine_status_idx" ON "LibraryFine"("status");

-- CreateIndex
CREATE INDEX "LibraryReservation_itemId_status_idx" ON "LibraryReservation"("itemId", "status");

-- CreateIndex
CREATE INDEX "LibraryReservation_studentId_status_idx" ON "LibraryReservation"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "HealthRecord_studentId_key" ON "HealthRecord"("studentId");

-- CreateIndex
CREATE INDEX "HealthRecordSealAction_healthRecordId_createdAt_idx" ON "HealthRecordSealAction"("healthRecordId", "createdAt");

-- CreateIndex
CREATE INDEX "HealthConsultation_studentId_consultationDate_idx" ON "HealthConsultation"("studentId", "consultationDate");

-- CreateIndex
CREATE INDEX "HealthConsultation_healthOfficerId_idx" ON "HealthConsultation"("healthOfficerId");

-- CreateIndex
CREATE INDEX "ImmunizationRecord_studentId_vaccineName_idx" ON "ImmunizationRecord"("studentId", "vaccineName");

-- CreateIndex
CREATE INDEX "HealthReferral_studentId_status_idx" ON "HealthReferral"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Dormitory_code_key" ON "Dormitory"("code");

-- CreateIndex
CREATE INDEX "Dormitory_gender_isActive_idx" ON "Dormitory"("gender", "isActive");

-- CreateIndex
CREATE INDEX "DormitoryRoom_dormitoryId_isActive_idx" ON "DormitoryRoom"("dormitoryId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "DormitoryRoom_dormitoryId_roomNumber_key" ON "DormitoryRoom"("dormitoryId", "roomNumber");

-- CreateIndex
CREATE INDEX "DormitoryAssignment_studentId_academicYear_semester_idx" ON "DormitoryAssignment"("studentId", "academicYear", "semester");

-- CreateIndex
CREATE INDEX "DormitoryAssignment_roomId_status_idx" ON "DormitoryAssignment"("roomId", "status");

-- CreateIndex
CREATE INDEX "DormitoryBilling_status_dueDate_idx" ON "DormitoryBilling"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "DormitoryBilling_assignmentId_billingMonth_key" ON "DormitoryBilling"("assignmentId", "billingMonth");

-- CreateIndex
CREATE INDEX "DormitoryIncident_studentId_resolutionStatus_idx" ON "DormitoryIncident"("studentId", "resolutionStatus");

-- CreateIndex
CREATE INDEX "DormitoryIncident_dormitoryId_occurredAt_idx" ON "DormitoryIncident"("dormitoryId", "occurredAt");

-- CreateIndex
CREATE INDEX "DormitoryVisitor_studentVisitedId_checkInAt_idx" ON "DormitoryVisitor"("studentVisitedId", "checkInAt");

-- CreateIndex
CREATE INDEX "Employer_industry_isActive_idx" ON "Employer"("industry", "isActive");

-- CreateIndex
CREATE INDEX "JobPosting_status_postedAt_idx" ON "JobPosting"("status", "postedAt");

-- CreateIndex
CREATE INDEX "JobPosting_employerId_idx" ON "JobPosting"("employerId");

-- CreateIndex
CREATE INDEX "JobApplication_studentId_status_idx" ON "JobApplication"("studentId", "status");

-- CreateIndex
CREATE INDEX "JobApplication_jobPostingId_status_idx" ON "JobApplication"("jobPostingId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "JobApplication_jobPostingId_studentId_key" ON "JobApplication"("jobPostingId", "studentId");

-- CreateIndex
CREATE INDEX "CareerEvent_status_eventDate_idx" ON "CareerEvent"("status", "eventDate");

-- CreateIndex
CREATE INDEX "CareerEventRegistration_eventId_attended_idx" ON "CareerEventRegistration"("eventId", "attended");

-- CreateIndex
CREATE UNIQUE INDEX "CareerEventRegistration_eventId_studentId_key" ON "CareerEventRegistration"("eventId", "studentId");

-- CreateIndex
CREATE INDEX "PlacementRecord_studentId_idx" ON "PlacementRecord"("studentId");

-- CreateIndex
CREATE INDEX "PlacementRecord_employerName_idx" ON "PlacementRecord"("employerName");

-- CreateIndex
CREATE UNIQUE INDEX "StudentOrg_code_key" ON "StudentOrg"("code");

-- CreateIndex
CREATE INDEX "StudentOrg_status_academicYear_idx" ON "StudentOrg"("status", "academicYear");

-- CreateIndex
CREATE INDEX "StudentOrg_category_isActive_idx" ON "StudentOrg"("category", "isActive");

-- CreateIndex
CREATE INDEX "OrgMembership_studentId_status_idx" ON "OrgMembership"("studentId", "status");

-- CreateIndex
CREATE INDEX "OrgMembership_orgId_status_idx" ON "OrgMembership"("orgId", "status");

-- CreateIndex
CREATE INDEX "OrgEvent_orgId_eventDate_idx" ON "OrgEvent"("orgId", "eventDate");

-- CreateIndex
CREATE INDEX "OrgEvent_status_eventDate_idx" ON "OrgEvent"("status", "eventDate");

-- CreateIndex
CREATE INDEX "OrgBudget_approvalStatus_idx" ON "OrgBudget"("approvalStatus");

-- CreateIndex
CREATE UNIQUE INDEX "OrgBudget_orgId_academicYear_semester_key" ON "OrgBudget"("orgId", "academicYear", "semester");

-- CreateIndex
CREATE INDEX "OrgTransaction_budgetId_transactionDate_idx" ON "OrgTransaction"("budgetId", "transactionDate");

-- CreateIndex
CREATE INDEX "SportsTeam_sport_academicYear_idx" ON "SportsTeam"("sport", "academicYear");

-- CreateIndex
CREATE INDEX "TeamMembership_studentId_eligibilityStatus_idx" ON "TeamMembership"("studentId", "eligibilityStatus");

-- CreateIndex
CREATE INDEX "SportsEvent_sport_eventDate_idx" ON "SportsEvent"("sport", "eventDate");

-- CreateIndex
CREATE INDEX "SportsEvent_status_idx" ON "SportsEvent"("status");

-- CreateIndex
CREATE INDEX "FacilityReservation_facilityName_startDateTime_endDateTime_idx" ON "FacilityReservation"("facilityName", "startDateTime", "endDateTime");

-- CreateIndex
CREATE INDEX "FacilityReservation_status_idx" ON "FacilityReservation"("status");

-- AddForeignKey
ALTER TABLE "LibraryCopy" ADD CONSTRAINT "LibraryCopy_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "LibraryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryBorrowing" ADD CONSTRAINT "LibraryBorrowing_copyId_fkey" FOREIGN KEY ("copyId") REFERENCES "LibraryCopy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryBorrowing" ADD CONSTRAINT "LibraryBorrowing_patronTypeId_fkey" FOREIGN KEY ("patronTypeId") REFERENCES "LibraryPatronType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryBorrowing" ADD CONSTRAINT "LibraryBorrowing_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryBorrowing" ADD CONSTRAINT "LibraryBorrowing_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryFine" ADD CONSTRAINT "LibraryFine_borrowingId_fkey" FOREIGN KEY ("borrowingId") REFERENCES "LibraryBorrowing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryReservation" ADD CONSTRAINT "LibraryReservation_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "LibraryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryReservation" ADD CONSTRAINT "LibraryReservation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryReservation" ADD CONSTRAINT "LibraryReservation_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthRecord" ADD CONSTRAINT "HealthRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthRecordSealAction" ADD CONSTRAINT "HealthRecordSealAction_healthRecordId_fkey" FOREIGN KEY ("healthRecordId") REFERENCES "HealthRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthConsultation" ADD CONSTRAINT "HealthConsultation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImmunizationRecord" ADD CONSTRAINT "ImmunizationRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthReferral" ADD CONSTRAINT "HealthReferral_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthReferral" ADD CONSTRAINT "HealthReferral_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "HealthConsultation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DormitoryRoom" ADD CONSTRAINT "DormitoryRoom_dormitoryId_fkey" FOREIGN KEY ("dormitoryId") REFERENCES "Dormitory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DormitoryAssignment" ADD CONSTRAINT "DormitoryAssignment_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "DormitoryRoom"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DormitoryAssignment" ADD CONSTRAINT "DormitoryAssignment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DormitoryBilling" ADD CONSTRAINT "DormitoryBilling_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "DormitoryAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DormitoryIncident" ADD CONSTRAINT "DormitoryIncident_dormitoryId_fkey" FOREIGN KEY ("dormitoryId") REFERENCES "Dormitory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DormitoryIncident" ADD CONSTRAINT "DormitoryIncident_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DormitoryVisitor" ADD CONSTRAINT "DormitoryVisitor_studentVisitedId_fkey" FOREIGN KEY ("studentVisitedId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPosting" ADD CONSTRAINT "JobPosting_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "Employer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobApplication" ADD CONSTRAINT "JobApplication_jobPostingId_fkey" FOREIGN KEY ("jobPostingId") REFERENCES "JobPosting"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobApplication" ADD CONSTRAINT "JobApplication_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareerEventRegistration" ADD CONSTRAINT "CareerEventRegistration_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CareerEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareerEventRegistration" ADD CONSTRAINT "CareerEventRegistration_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlacementRecord" ADD CONSTRAINT "PlacementRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentOrg" ADD CONSTRAINT "StudentOrg_adviserId_fkey" FOREIGN KEY ("adviserId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgMembership" ADD CONSTRAINT "OrgMembership_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "StudentOrg"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgMembership" ADD CONSTRAINT "OrgMembership_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgEvent" ADD CONSTRAINT "OrgEvent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "StudentOrg"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgBudget" ADD CONSTRAINT "OrgBudget_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "StudentOrg"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgTransaction" ADD CONSTRAINT "OrgTransaction_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "OrgBudget"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SportsTeam" ADD CONSTRAINT "SportsTeam_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMembership" ADD CONSTRAINT "TeamMembership_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "SportsTeam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMembership" ADD CONSTRAINT "TeamMembership_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

