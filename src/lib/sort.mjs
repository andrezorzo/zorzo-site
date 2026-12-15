// Sort comparators the pages share, with no import, so the build tests can load the modules that use them.

/** Two texts in code-unit order, as a sort comparator (the rounds' folders, the results' candidates). */
export const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
