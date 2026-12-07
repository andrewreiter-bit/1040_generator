/**
 * States with no tax on wages: Alaska, Florida, Nevada, New Hampshire, South Dakota, Tennessee, Texas,
 * Washington and Wyoming. (Washington taxes some capital gains and New Hampshire taxed interest and
 * dividends through 2024, but neither taxes wages.) An employer or payer there withholds no state income
 * tax, so its W-2 or 1099-R has nothing in the state boxes.
 */
export const NO_WAGE_TAX_STATES: ReadonlySet<string> = new Set(["AK", "FL", "NV", "NH", "SD", "TN", "TX", "WA", "WY"]);

/** True when the state taxes wages, so withholding there makes sense. */
export const taxesWages = (state: string | undefined): boolean => !!state && !NO_WAGE_TAX_STATES.has(state);
