/**
 * Default SET instrument v1 — 15 items across Teaching Effectiveness,
 * Assessment, Communication, Professionalism, plus an Overall item.
 * Scale: 5 = Excellent … 1 = Poor. Versioned: αdmιn-cloned instruments carry
 * their own { version, items } payload in FacultyEvaluationPeriod.instrumentJson.
 */
export interface EvaluationItem {
  id: string;
  category: string;
  text: string;
  scale: string;
  required: boolean;
  allowComment: boolean;
}

export const DEFAULT_INSTRUMENT_V1 = {
  version: "v1",
  scaleLabel: "5 = Excellent, 4 = Very Satisfactory, 3 = Satisfactory, 2 = Fair, 1 = Poor",
  items: [
    { id: "TE1", category: "Teaching Effectiveness", text: "The instructor explains concepts clearly and logically.", scale: "1-5", required: true, allowComment: true },
    { id: "TE2", category: "Teaching Effectiveness", text: "The instructor demonstrates mastery of the subject matter.", scale: "1-5", required: true, allowComment: false },
    { id: "TE3", category: "Teaching Effectiveness", text: "Lessons are organized and well-paced.", scale: "1-5", required: true, allowComment: false },
    { id: "TE4", category: "Teaching Effectiveness", text: "The instructor uses varied teaching strategies appropriate to the class.", scale: "1-5", required: true, allowComment: true },
    { id: "AS1", category: "Assessment", text: "Assessments fairly measure what was taught.", scale: "1-5", required: true, allowComment: false },
    { id: "AS2", category: "Assessment", text: "Feedback on graded work is timely and useful.", scale: "1-5", required: true, allowComment: true },
    { id: "AS3", category: "Assessment", text: "Grading criteria are clear and applied consistently.", scale: "1-5", required: true, allowComment: false },
    { id: "CM1", category: "Communication", text: "The instructor communicates requirements and expectations clearly.", scale: "1-5", required: true, allowComment: false },
    { id: "CM2", category: "Communication", text: "The instructor is approachable and responsive to questions.", scale: "1-5", required: true, allowComment: true },
    { id: "CM3", category: "Communication", text: "Class discussions encourage participation.", scale: "1-5", required: true, allowComment: false },
    { id: "PR1", category: "Professionalism", text: "The instructor comes to class prepared and on time.", scale: "1-5", required: true, allowComment: false },
    { id: "PR2", category: "Professionalism", text: "The instructor treats students respectfully and fairly.", scale: "1-5", required: true, allowComment: true },
    { id: "PR3", category: "Professionalism", text: "The instructor models integrity and academic honesty.", scale: "1-5", required: true, allowComment: false },
    { id: "OV1", category: "Overall", text: "Overall, this instructor is effective.", scale: "1-5", required: true, allowComment: true },
    { id: "OV2", category: "Overall", text: "I would recommend this instructor to other students.", scale: "1-5", required: true, allowComment: true },
  ] as EvaluationItem[],
};
