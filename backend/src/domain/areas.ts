/**
 * Subject areas used for subject-specific ECTS requirements.
 * German admission boards typically demand e.g. "30 ECTS in mathematics" or
 * "60 ECTS in computer science"; we bucket every course into one area.
 */
export const AREAS = [
  "mathematics",
  "computer_science",
  "electrical",
  "mechanical",
  "physics",
  "chemistry",
  "biology",
  "civil",
  "materials",
  "business",
  "economics",
  "humanities",
  "project",
  "other",
] as const;

export type Area = (typeof AREAS)[number];

export const AREA_LABELS: Record<Area, string> = {
  mathematics: "Mathematics & Statistics",
  computer_science: "Computer Science",
  electrical: "Electrical & Electronics",
  mechanical: "Mechanical & Production",
  physics: "Physics",
  chemistry: "Chemistry",
  biology: "Biology & Life Sciences",
  civil: "Civil & Environmental",
  materials: "Materials Science",
  business: "Business & Management",
  economics: "Economics",
  humanities: "Humanities & Languages",
  project: "Projects, Internship & Thesis",
  other: "Other",
};

// Ordered: first match wins, so more specific patterns come first.
const RULES: Array<[Area, RegExp]> = [
  ["project", /\b(project|internship|thesis|dissertation|seminar|industrial training|capstone|viva)/i],
  ["humanities", /\b(communication skills|professional communication|technical writing|english\b)/i],
  ["mathematics", /\b(math|mathematics|calculus|linear algebra|algebra|probability|statistic|stochastic|discrete|numerical|differential equation|transform|optimi[sz]ation|operations research|complex variable|graph theory|vector)/i],
  ["computer_science", /\b(computer|comput|programming|program design|data structure|algorithm|operating system|database|dbms|software|compiler|automata|theory of computation|machine learning|deep learning|artificial intelligence|\bai\b|data mining|big data|data science|cloud\b|web\b|network security|cryptograph|information security|cyber|object oriented|oop\b|python|java|c\+\+|information retrieval|computer vision|nlp\b|natural language|distributed system|parallel)/i],
  ["electrical", /\b(electric|electronic|circuit|signal|control system|power system|power electronics|communication|vlsi|microprocessor|microcontroller|embedded|digital logic|digital system|analog|antenna|electromagnetic|instrumentation|semiconductor|telecommunication|dsp\b)/i],
  ["mechanical", /\b(mechanic|thermodynamic|fluid|heat transfer|manufactur|machine design|kinematic|dynamics of machin|strength of material|solid mechanic|cad\b|cam\b|automobile|automotive|robotic|production|turbo|ic engine|refrigeration|mechatronic)/i],
  ["materials", /\b(material|metallurg|polymer|ceramic|composite)/i],
  ["civil", /\b(civil|structural|geotechn|surveying|concrete|hydrology|hydraulic|transportation engineering|environmental engineering|construction)/i],
  ["physics", /\b(physic|optics|quantum|mechanics of particles|electrodynamic)/i],
  ["chemistry", /\b(chemi|chemical)/i],
  ["biology", /\b(biolog|bio\b|bio-|genetic|microbio|biochem|life science|physiology|ecology)/i],
  ["economics", /\b(economic|econometric)/i],
  ["business", /\b(management|business|accounting|finance|marketing|entrepreneur|organi[sz]ational|human resource|supply chain)/i],
  ["humanities", /\b(english|communication skills|ethics|history|philosophy|psychology|sociology|language|german|french|professional skills|soft skill|constitution|environmental studies)/i],
];

export function classifyCourse(name: string): Area {
  const n = name.trim();
  if (!n) return "other";
  for (const [area, re] of RULES) if (re.test(n)) return area;
  return "other";
}

export function isArea(v: unknown): v is Area {
  return typeof v === "string" && (AREAS as readonly string[]).includes(v);
}
