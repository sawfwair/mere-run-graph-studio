// Reading size is easy to lose one rule at a time, so every main screen is
// measured. Sizes are the ones the stylesheet asks for, before any canvas zoom.
const SMALLEST = 11;
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** @typedef {import('playwright').Page} Page */
/** @typedef {[name: string, query: string, viewport: { width: number, height: number }, open?: (page: Page) => Promise<void>]} Screen */

/** @type {(name: string) => (page: Page) => Promise<void>} */
const tab = (name) => async (page) => { await page.getByRole('tab', { name }).first().click(); };
/** @type {(page: Page) => Promise<void>} */
const ask = async (page) => {
  await page.getByRole('button', { name: 'Ask for a change', exact: true }).click();
  await page.getByRole('textbox', { name: 'What would you like to change?' }).fill('Make it moodier and add music');
  await page.keyboard.press('Enter');
  await page.getByRole('list', { name: 'Suggested changes' }).waitFor();
};
/** @type {(page: Page) => Promise<void>} */
const example = async (page) => {
  await page.getByRole('region', { name: 'Examples' }).getByRole('button').first().click();
  await page.getByRole('dialog').waitFor();
};
/** @type {Screen[]} */
const SCREENS = [
  ['canvas', 'example=1', DESKTOP], ['pro canvas', 'mode=pro&focus=0', DESKTOP], ['start screen', 'empty=1&local=1', DESKTOP],
  ['app', 'example=1', DESKTOP, tab('App')], ['settings', 'setup=1', DESKTOP], ['landing page', 'landing=1', DESKTOP],
  ['phone canvas', 'example=1', PHONE], ['phone start screen', 'empty=1&local=1', PHONE], ['phone app', 'example=1', PHONE, tab('App')],
  ['phone library', '', PHONE, tab('Library')], ['phone inspector', 'mode=pro', PHONE, tab('Inspect')], ['phone board', '', PHONE, tab('Board')],
  ['ask', 'local=1', DESKTOP, ask], ['phone ask', 'local=1', PHONE, ask],
  ['example', 'empty=1&local=1', DESKTOP, example], ['phone example', 'empty=1&local=1', PHONE, example],
];

/** @param {number} smallest */
function smallText(smallest) {
  const found = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    const text = node.textContent?.trim();
    if (!text || !parent?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const size = parseFloat(getComputedStyle(parent).fontSize);
    // A size of zero hides a label beside an icon on purpose.
    if (size > 0 && size < smallest) found.set(`${parent.className || parent.tagName.toLowerCase()}: ${size}px`, text.slice(0, 40));
  }
  return [...found].map(([where, text]) => `${where} “${text}”`);
}

/**
 * @param {import('playwright').Browser} browser
 * @param {string} base
 */
export async function verifyTextSizes(browser, base) {
  const problems = await Promise.all(SCREENS.map(async ([name, query, viewport, open]) => {
    const page = await browser.newPage({ viewport });
    try {
      await page.goto(`${base}/?${query}`, { waitUntil: 'networkidle' });
      if (open) await open(page);
      return (await page.evaluate(smallText, SMALLEST)).map((problem) => `${name}: ${problem}`);
    } finally {
      await page.close();
    }
  }));
  if (problems.flat().length) throw new Error(`Text smaller than ${SMALLEST}px:\n${problems.flat().join('\n')}`);
  console.log(`✓ no text under ${SMALLEST}px on ${SCREENS.length} screens`);
}
