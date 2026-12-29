-- OjtEvaluation.evaluatorId is polymorphic (User id for faculty/supervisor,
-- Student id for STUDENT_SELF). Drop the FK so self-evaluations are valid.
ALTER TABLE "OjtEvaluation" DROP CONSTRAINT IF EXISTS "OjtEvaluation_evaluatorId_fkey";
