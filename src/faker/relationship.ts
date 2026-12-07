import type { Dependent } from "./taxpayer";

/** Words for the relationship column when the dependent's sex is known; other categories print as they are. */
const BY_SEX: Partial<Record<Dependent["relationship"], { female: string; male: string }>> = {
  Child: { female: "Daughter", male: "Son" },
  Stepchild: { female: "Stepdaughter", male: "Stepson" },
  Grandchild: { female: "Granddaughter", male: "Grandson" },
  Sibling: { female: "Sister", male: "Brother" },
  Parent: { female: "Mother", male: "Father" },
};

/**
 * What a preparer writes in the 1040's "Relationship to you" column: son or daughter, not "Child",
 * as tax software and e-file returns do. `relationship` stays the category the credit tests use;
 * this is only the label printed on the forms.
 */
export function relationshipLabel(d: Pick<Dependent, "relationship" | "sex">): string {
  const words = BY_SEX[d.relationship];
  return words && d.sex ? words[d.sex] : d.relationship;
}

/** The sex a written relationship implies ("Stepdaughter" → female), for reading one back in; undefined for "Child". */
export function sexFromRelationship(text: string): Dependent["sex"] {
  if (/(daughter|sister|mother|niece)$/i.test(text.trim())) return "female";
  if (/(son|brother|father|nephew)$/i.test(text.trim())) return "male";
  return undefined;
}
