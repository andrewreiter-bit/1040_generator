/**
 * Synthetic college expenses for Form 8863, drawn AFTER every other draw so seeds keep
 * their households. Never on a married-filing-separately return (no education credits).
 *
 *   About 25% of filers 38 and older (not MFS) also have a college-age child: a new
 *   dependent, 18–23, full-time student, appended after the existing dependents (so
 *   earlier indexes, e.g. dependent care, don't move). Profiles otherwise only draw
 *   children 0–17.
 *   Dependents 18–23 marked as full-time students: about 70% get a Form 1098-T. Their year
 *   in college follows their age (18 → first year), so a 22- or 23-year-old has finished 4
 *   years and the AOTC was claimed for 4 years: they're graduate students on the lifetime
 *   learning credit. Tuition $4,000–$30,000, scholarships for about 40% (up to 60% of
 *   tuition), and $200–$1,200 of course materials bought elsewhere.
 *   The filer or spouse, 24–50: about 5% take part-time graduate courses (lifetime
 *   learning credit only), $2,000–$15,000 of tuition.
 */
import { Faker, en } from "@faker-js/faker";
import { Education, EducationInstitution, EducationStudent, FakeTaxpayer } from "./taxpayer";
import { fakeEin, fakeDependentSsn } from "./tin";
import { cityStateZip } from "./zip";

const round2 = (n: number) => Math.round(n * 100) / 100;
const dollars = (faker: Faker, min: number, max: number) => round2(faker.number.float({ min, max, fractionDigits: 2 }));

function institution(faker: Faker): EducationInstitution {
  return {
    name: `${faker.location.city()} ${faker.helpers.arrayElement(["State University", "Community College", "College", "Institute of Technology"])}`,
    street: faker.location.streetAddress(),
    city: cityStateZip(faker),
    ein: fakeEin(faker),
  };
}

export function buildEducation(faker: Faker, t: FakeTaxpayer): Education | undefined {
  const students: EducationStudent[] = [];
  const birthYear = (dob: string | null) => (dob ? Number(dob.split("/")[2]) : NaN);
  const addCollegeChild = faker.datatype.boolean({ probability: 0.25 });
  const collegeAge = faker.number.int({ min: 18, max: 23 });
  if (addCollegeChild && t.filingStatus !== "MFS" && t.taxYear - birthYear(t.dateOfBirth) >= 38) {
    // The college age's parity picks the sex, so no new draw; firstName(sex) is one draw like firstName().
    const sex = collegeAge % 2 ? "male" : "female";
    t.dependents.push({
      firstName: faker.person.firstName(sex),
      lastName: t.lastName,
      ssn: fakeDependentSsn(faker),
      relationship: "Child",
      sex,
      birthYear: t.taxYear - collegeAge,
      monthsInHome: 12,               // time away at school is a temporary absence
      fullTimeStudent: true,
      qualifiesChildTaxCredit: false,
      qualifiesOtherDependent: true,
    });
  }
  t.dependents.forEach((d, i) => {
    const age = t.taxYear - d.birthYear;
    if (!faker.datatype.boolean({ probability: 0.7 }) || !d.fullTimeStudent || age < 18 || age > 23) return;
    const years = age - 18;               // years of college completed before this one
    const tuition = dollars(faker, 4000, 30000);
    const scholarships = faker.datatype.boolean({ probability: 0.4 }) ? dollars(faker, 500, tuition * 0.6) : 0;
    students.push({
      student: i, institution: institution(faker), tuitionPaid: tuition, scholarships,
      courseMaterials: dollars(faker, 200, 1200),
      halfTime: true, graduate: years >= 4, completedFirst4Years: years >= 4, aotcPriorYears: Math.min(4, years),
    });
  });
  const adults: Array<["primary" | "spouse", string | null]> = [["primary", t.dateOfBirth]];
  if (t.filingStatus === "MFJ") adults.push(["spouse", t.spouseDateOfBirth]);
  for (const [who, dob] of adults) {
    const age = t.taxYear - birthYear(dob);
    if (!faker.datatype.boolean({ probability: 0.05 }) || !(age >= 24 && age <= 50)) continue;
    students.push({
      student: who, institution: institution(faker), tuitionPaid: dollars(faker, 2000, 15000), scholarships: 0,
      halfTime: false, graduate: true, completedFirst4Years: true, aotcPriorYears: 4,
    });
  }
  return students.length && t.filingStatus !== "MFS" ? { students } : undefined;
}

const LOAN_SERVICERS = ["Nelnet", "MOHELA", "Aidvantage", "EdFinancial Services", "Navient Solutions", "Sallie Mae Bank", "SoFi Lending Corp"];

/**
 * Student loan interest (Schedule 1 line 21, Form 1098-E): about a quarter of households where someone
 * on the return is under 45 paid interest on student loans, $200–$3,200 for the year (the deduction
 * stops at $2,500 and phases out with income). Not on separate returns, where it isn't allowed.
 * 2025 on (earlier years stay as they were). Own seeded stream, so the other draws don't change.
 */
export function addStudentLoanInterest(t: FakeTaxpayer): void {
  if (t.taxYear < 2025 || t.filingStatus === "MFS" || t.studentLoanInterestPaid) return;
  const f = new Faker({ locale: [en] });
  f.seed(t.seed * 7919 + 107);
  const ageOf = (dob?: string | null) => (dob ? t.taxYear - Number(dob.split("/")[2]) : 99);
  const young = ageOf(t.dateOfBirth) < 45 || (t.filingStatus === "MFJ" && ageOf(t.spouseDateOfBirth) < 45);
  const go = f.datatype.boolean({ probability: 0.25 });
  const paid = Math.round(f.number.float({ min: 200, max: 3200, fractionDigits: 2 }) * 100) / 100;
  const servicer = f.helpers.arrayElement(LOAN_SERVICERS);
  const tin = fakeEin(f);
  if (!young || !go) return;
  t.studentLoanInterestPaid = paid;
  t.studentLoanLender = { name: servicer, tin };
}
