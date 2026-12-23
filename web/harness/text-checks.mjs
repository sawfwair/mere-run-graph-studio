// Reading size and contrast are easy to lose one rule at a time, so every main
// screen is measured in both appearances. Sizes are the ones the stylesheet
// asks for, before any canvas zoom.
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
// Clicking waits for the page to be ready. A shortcut pressed on a slow machine
// can come before the page is listening.
/** @type {(button: RegExp) => (page: Page) => Promise<void>} */
const dialog = (button) => async (page) => { await page.getByRole('button', { name: button }).click(); await page.getByRole('dialog').waitFor(); };
/** @type {(page: Page) => Promise<void>} */
const run = async (page) => {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('progressbar', { name: 'Step progress' }).first().waitFor();
};
/** @type {(page: Page) => Promise<void>} */
const selectNode = async (page) => { await page.locator('.react-flow__node-workflow .workflow-node-header').first().click(); };
/** @type {(page: Page) => Promise<void>} */
const lockedDrives = async (page) => { await page.getByRole('radio', { name: 'Image', exact: true }).click(); await page.locator('.unread-places').waitFor(); };
/** @type {(page: Page) => Promise<void>} */
const lockedDrivesReview = async (page) => {
  await lockedDrives(page);
  await page.getByRole('textbox', { name: 'Describe what to make' }).fill('A harbour at dawn');
  await page.getByRole('button', { name: 'Get model and generate', exact: true }).click();
  await page.locator('.model-install-sheet .unread-places').waitFor();
};
/** @type {Screen[]} */
const SCREENS = [
  ['canvas', 'example=1', DESKTOP], ['pro canvas', 'mode=pro&focus=0', DESKTOP], ['start screen', 'empty=1&local=1', DESKTOP],
  ['app', 'example=1', DESKTOP, tab('App')], ['settings', 'setup=1', DESKTOP], ['landing page', 'landing=1', DESKTOP],
  ['phone canvas', 'example=1', PHONE], ['phone start screen', 'empty=1&local=1', PHONE], ['phone app', 'example=1', PHONE, tab('App')],
  ['phone library', '', PHONE, tab('Library')], ['phone inspector', 'mode=pro', PHONE, tab('Inspect')], ['phone board', '', PHONE, tab('Board')],
  ['ask', 'local=1', DESKTOP, ask], ['phone ask', 'local=1', PHONE, ask],
  ['locked drives', 'empty=1&local=1&models=locked', DESKTOP, lockedDrives], ['phone locked drives', 'empty=1&local=1&models=locked', PHONE, lockedDrivesReview],
  ['example', 'empty=1&local=1', DESKTOP, example], ['phone example', 'empty=1&local=1', PHONE, example],
  ['selected node', 'mode=pro&example=1&focus=0', DESKTOP, selectNode], ['running', 'live=1&hold=1', DESKTOP, run],
  ['prepare', 'mode=pro', DESKTOP, tab('Prepare')], ['program', 'mode=pro', DESKTOP, tab('Program')], ['JSON', 'mode=pro', DESKTOP, tab('JSON')], ['runs', 'mode=pro', DESKTOP, tab('Runs')],
  ['search', 'example=1', DESKTOP, dialog(/^Search/)], ['help', 'example=1', DESKTOP, dialog(/^Shortcuts and tips$/)], ['first setup', 'setup=missing', DESKTOP],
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

/** Waits out anything that is still moving or fading, however slow the machine is. */
async function settled() {
  const ending = document.getAnimations().filter((animation) => animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime));
  await Promise.allSettled(ending.map((animation) => animation.finished));
}

/** Text that is too faint against what is painted behind it, by the WCAG ratios. */
function faintText() {
  /** @typedef {{ rgb: number[], alpha: number }} Paint */
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  if (!canvas) throw Error('Colors cannot be read without a canvas');
  /** @type {(color: string) => Paint} */
  const read = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = canvas.getImageData(0, 0, 1, 1).data;
    return { rgb: [red, green, blue], alpha: alpha / 255 };
  };
  /** @type {(top: Paint, under: number[]) => number[]} */
  const over = (top, under) => top.rgb.map((value, index) => value * top.alpha + under[index] * (1 - top.alpha));
  /** @type {(rgb: number[]) => number} */
  const luminance = (rgb) => {
    const [red, green, blue] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  /** @type {(from: Element) => { behind: number[], opacity: number }} */
  const surroundings = (from) => {
    /** @type {Paint[]} */
    const layers = [];
    let opacity = 1;
    for (let element = /** @type {Element | null} */ (from); element; element = element.parentElement) {
      const style = getComputedStyle(element);
      opacity *= Number(style.opacity);
      if (layers.at(-1)?.alpha !== 1) layers.push(read(style.backgroundColor));
    }
    return { behind: layers.reduceRight((under, layer) => over(layer, under), [255, 255, 255]), opacity };
  };
  /** @type {(element: Element) => number} */
  const contrast = (element) => {
    const { behind, opacity } = surroundings(element);
    const ink = read(getComputedStyle(element).color);
    const pair = [luminance(over({ rgb: ink.rgb, alpha: ink.alpha * opacity }, behind)), luminance(behind)];
    return (Math.max(...pair) + 0.05) / (Math.min(...pair) + 0.05);
  };
  /** @type {(element: Element) => boolean} */
  const readable = (element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    && !element.closest(':disabled, option, [aria-hidden="true"]') && parseFloat(getComputedStyle(element).fontSize) > 0;
  const found = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    const text = node.textContent?.trim();
    if (!text || !parent || !readable(parent)) continue;
    const ratio = contrast(parent);
    const needed = parseFloat(getComputedStyle(parent).fontSize) >= 24 ? 3 : 4.5;
    if (ratio < needed) found.set(`${parent.className || parent.tagName.toLowerCase()}: ${ratio.toFixed(2)} to 1`, text.slice(0, 40));
  }
  return [...found].map(([where, text]) => `${where} “${text}”`);
}

/** @type {(browser: import('playwright').Browser, base: string, screen: Screen) => Promise<string[]>} */
async function hardToRead(browser, base, [name, query, viewport, open]) {
  const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
  try {
    await page.goto(`${base}/?${query}`, { waitUntil: 'networkidle' });
    if (open) await open(page);
    await page.evaluate(settled);
    const small = await page.evaluate(smallText, SMALLEST);
    const light = await page.evaluate(faintText);
    await page.evaluate(() => { document.documentElement.classList.add('dark'); });
    await page.evaluate(settled);
    const dark = await page.evaluate(faintText);
    return [...small, ...light.map((problem) => `light, ${problem}`), ...dark.map((problem) => `dark, ${problem}`)].map((problem) => `${name}: ${problem}`);
  } finally {
    await page.close();
  }
}

/**
 * @param {import('playwright').Browser} browser
 * @param {string} base
 */
export async function verifyText(browser, base) {
  // A few pages at a time, because other checks run beside this one.
  const waiting = SCREENS.values();
  /** @type {string[]} */
  const problems = [];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (const screen of waiting) problems.push(...await hardToRead(browser, base, screen));
  }));
  if (problems.length) throw new Error(`Text that is hard to read (under ${SMALLEST}px, or under 4.5 to 1 contrast):\n${problems.join('\n')}`);
  console.log(`✓ no text under ${SMALLEST}px or 4.5 to 1 contrast on ${SCREENS.length} screens, light and dark`);
}

/**
 * The Appearance menu follows the system until a person picks a side.
 * @param {import('playwright').Browser} browser
 * @param {string} base
 */
export async function verifyAppearance(browser, base) {
  await Promise.all([DESKTOP, PHONE].map(async (viewport) => {
    const page = await browser.newPage({ viewport, colorScheme: 'dark' });
    try {
      await page.goto(`${base}/?theme=system`, { waitUntil: 'networkidle' });
      await page.locator('html[data-theme="dark"]').waitFor();
      await page.getByRole('button', { name: 'Appearance' }).click();
      const menu = page.getByRole('menu');
      await menu.waitFor();
      const box = await menu.boundingBox();
      if (!box || box.x < 0 || box.y < 0 || box.x + box.width > viewport.width || box.y + box.height > viewport.height) throw new Error('The Appearance menu does not fit the window');
      if (await page.getByRole('menuitemradio', { name: 'Match system' }).getAttribute('aria-checked') !== 'true') throw new Error('The Appearance menu does not show the current choice');
      await page.getByRole('menuitemradio', { name: 'Light' }).click();
      await page.locator('html[data-theme="light"]').waitFor();
      await page.emulateMedia({ colorScheme: 'light' });
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.locator('html[data-theme="light"]').waitFor();
      if (viewport === PHONE) return; // phones have no Search button
      // Return picks the first result, so the name someone types has to lead.
      await page.getByRole('button', { name: /^Search/ }).click();
      await page.getByRole('combobox', { name: 'Search commands' }).fill('dark');
      await page.keyboard.press('Enter');
      await page.locator('html[data-theme="dark"]').waitFor();
    } finally {
      await page.close();
    }
  }));
  console.log('✓ the Appearance menu follows the system, then keeps the chosen side, and search can change it');
}
