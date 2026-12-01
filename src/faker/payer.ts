/**
 * Distinct payers for the page-tier presets (`--same-taxpayer`): each W-2, 1099, 1098 or K-1 copy
 * gets its own seeded employer/issuer. Kept out of factory.ts because generate_returns.sh copies a
 * profile over that file.
 */
import { Faker, en } from "@faker-js/faker";
import { zipInState } from "./zip";

export interface FakePayer {
  name: string;
  ein: string;
  address: { street: string; city: string; state: string; zip: string };
  wages: number;
  interest: number;
  dividends: number;
  nonemployeeComp: number;
}

/** Valid IRS EIN prefixes (campus/area codes). Same draws as factory.ts's fakeEIN. */
function fakeEIN(faker: Faker): string {
  const prefixes = [10,12,11,13,14,15,16,20,21,22,23,24,25,26,27,
                    30,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,
                    47,48,50,51,52,53,54,55,56,57,58,59,60,61,62,63,
                    64,65,66,67,68,71,72,73,74,75,76,77,80,81,82,83,
                    84,85,86,87,88,90,91,92,93,94,95,98,99];
  const prefix = faker.helpers.arrayElement(prefixes);
  const suffix = faker.number.int({ min: 1000000, max: 9999999 });
  return `${prefix}-${suffix}`;
}

function fakeDollar(faker: Faker, min: number, max: number): number {
  return Math.round(faker.number.float({ min, max, fractionDigits: 2 }) * 100) / 100;
}

export function createPayer(seed: number): FakePayer {
  const faker = new Faker({ locale: [en] });
  faker.seed(seed);

  const state = faker.location.state({ abbreviated: true });

  return {
    name: faker.company.name(),
    ein: fakeEIN(faker),
    address: {
      street: faker.location.streetAddress(),
      city: faker.location.city(),
      state,
      zip: zipInState(state, faker.location.zipCode()),
    },
    wages: fakeDollar(faker, 15000, 120000),
    interest: fakeDollar(faker, 10, 2500),
    dividends: fakeDollar(faker, 50, 5000),
    nonemployeeComp: fakeDollar(faker, 600, 25000),
  };
}
