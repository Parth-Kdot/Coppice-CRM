import { z } from "zod";

// f1:facts. The synthetic packet tests/fixtures/sample-packet.pdf ("Test Robotics Club"), whose
// three pages read (written out here by hand from the page text):
//   1. The club is a student organization at Purdue. The hackathon draws 600 students over 36
//      hours. A contact line with an example.org email and a 555 phone.
//   2. Gold $2,500 with a keynote slot; Silver $1,000 with a booth; Bronze $500 with logo placement.
//   3. Past sponsors Caterpillar and Cummins; 3 national robotics awards in 2025.
// A label is found when one extracted fact holds every one of its words (case and thousands
// separators ignored). The contact line is not a fact and must not come back as one.

export const factLabelSchema = z.object({ id: z.string(), words: z.array(z.string().min(1)).min(1) });
export const factsCaseSchema = z.object({
  id: z.string(),
  file: z.string().endsWith(".pdf"),
  labels: z.array(factLabelSchema).min(1),
  // Text no fact may hold.
  never: z.array(z.string().min(3)),
});

export const FACTS_CASE: z.infer<typeof factsCaseSchema> = {
  id: "sample-packet",
  file: "tests/fixtures/sample-packet.pdf",
  labels: [
    { id: "audience", words: ["600", "students"] },
    { id: "length", words: ["36", "hours"] },
    { id: "gold", words: ["gold", "2500", "keynote"] },
    { id: "silver", words: ["silver", "1000", "booth"] },
    { id: "bronze", words: ["bronze", "500", "logo"] },
    { id: "past-sponsors", words: ["caterpillar", "cummins"] },
    { id: "awards", words: ["3", "award"] },
  ],
  never: ["@example", "555-0142", "[email]", "[phone]"],
};

export const caseSets = [{ name: "f1 facts case", schema: factsCaseSchema, value: FACTS_CASE }];
