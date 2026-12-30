// Drives the editor the way a person would: start, edit, save, and reopen.
import { resolve } from 'node:path';

/**
 * @param {import('playwright').Page} page
 * @param {string} base
 * @param {string} outDir
 * @param {'canvas' | 'desktop' | 'files'} part Which checks to run, so each part can have its own page.
 */
export async function verifyEditing(page, base, outDir, part) {
  const desktop = { width: 1600, height: 1000 };
  const mobile = { width: 390, height: 844 };
  const nodes = page.locator('.react-flow__node-workflow');
  const button = (/** @type {string} */ name) => page.getByRole('button', { name, exact: true });
  const tab = (/** @type {string} */ name) => page.getByRole('tab', { name, exact: true });
  const node = (/** @type {string} */ id) => page.locator(`.react-flow__node[data-id="${id}"]`);
  const header = (/** @type {string} */ id) => node(id).locator('.workflow-node-header');
  const port = (/** @type {string} */ id, /** @type {string} */ name) => node(id).locator(`.react-flow__handle[data-handleid="${name}"]`);
  const tell = (/** @type {string} */ event) => page.evaluate((name) => { window.dispatchEvent(new Event(name)); }, event);
  const press = (/** @type {string} */ key) => page.keyboard.press(`ControlOrMeta+${key}`);
  const shot = async (/** @type {string} */ name) => {
    await page.waitForTimeout(300); // let menus and dialogs finish appearing
    await page.screenshot({ path: resolve(outDir, `${name}.png`) });
  };

  async function open(/** @type {string} */ query, viewport = desktop) {
    await page.setViewportSize(viewport);
    await page.goto(`${base}/?${query}`, { waitUntil: 'networkidle' });
  }
  async function expectCount(/** @type {import('playwright').Locator} */ locator, /** @type {number} */ count, /** @type {string} */ what) {
    if (count) await locator.nth(count - 1).waitFor();
    else await locator.first().waitFor({ state: 'detached' });
    if (await locator.count() !== count) throw Error(`${what}: expected ${count}, saw ${await locator.count()}`);
  }
  async function fileMenu(/** @type {string} */ item) {
    await button('File').click();
    await page.getByRole('menuitem', { name: item }).click();
  }
  async function dragWire(/** @type {import('playwright').Locator} */ from, /** @type {number} */ x, /** @type {number} */ y) {
    await from.hover();
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 12 });
    await page.mouse.up();
  }

  async function verifyStart() {
    await open('empty=1&live=1');
    await page.getByRole('radio', { name: 'Image', exact: true }).click();
    await page.getByRole('textbox', { name: 'Describe what to make' }).fill('A harbour at dawn');
    await shot('start-screen');
    await button('Generate').click();
    await page.locator('.app-progress').waitFor();
    await shot('app-running');
    await page.getByText('just now').waitFor({ timeout: 12_000 });
    await page.locator('.app-output img').waitFor();
    await page.locator('.app-prompt textarea').fill('A harbour at dusk');
    await page.getByText('From before your changes').waitFor();
    await shot('app-result');
    console.log('✓ a sentence on the start screen becomes a workflow, runs, and shows its result');
  }

  async function verifyAppForm() {
    await open('live=failed');
    await tab('App').click();
    await button('Create form').click();
    await page.locator('.app-prompt').nth(1).waitFor();
    await shot('app-form');
    await page.locator('.app-run').click();
    await page.locator('.app-run-failed').waitFor({ timeout: 12_000 });
    await page.locator('.app-run-failed .execution-failed').getByText('Generate video').waitFor();
    await shot('app-failed');
    console.log('✓ the App view offers a form and names the step that failed');
  }

  async function verifyClipboard() {
    await open('live=1');
    await header('render').click();
    await press('c'); await press('v');
    await expectCount(nodes, 3, 'Paste');
    await press('d');
    await expectCount(nodes, 4, 'Duplicate');
    await press('a'); await press('x');
    await expectCount(nodes, 0, 'Cut');
    await press('z');
    await expectCount(nodes, 4, 'Undo cut');
    await press('z'); await press('z');
    await expectCount(nodes, 2, 'Undo paste');
    await press('a'); await press('c');
    await fileMenu('New workflow');
    await button('Don’t save').click();
    await page.locator('.start-screen').waitFor();
    await page.locator('.react-flow__pane').click({ position: { x: 20, y: 300 } });
    await press('v');
    await expectCount(nodes, 2, 'Paste into another workflow');
    await expectCount(page.locator('.react-flow__edge'), 1, 'Pasted connections');
    console.log('✓ copy, paste, duplicate, cut, and undo work within and between workflows');
  }

  async function verifyKeyboardMove() {
    await open('live=1');
    await header('render').click();
    const place = () => node('render').evaluate((element) => element.style.transform);
    const before = await place();
    await node('render').focus();
    for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowRight');
    await page.waitForFunction((was) => document.querySelector('.react-flow__node[data-id="render"]')?.getAttribute('style')?.includes(was) === false, before);
    const moved = await place();
    await tab('App').click(); await tab('Canvas').click();
    if (await place() !== moved) throw Error('Arrow-key moves were lost when switching views');
    await button('Undo').click();
    await page.waitForFunction((was) => document.querySelector('.react-flow__node[data-id="render"]')?.getAttribute('style')?.includes(was), before);
    console.log('✓ arrow-key moves are kept and undo as one step');
  }

  async function verifyWireDrop() {
    await open('live=1');
    await dragWire(port('render', 'image'), 900, 320);
    const search = page.getByPlaceholder('Connect to…');
    await search.waitFor();
    if (!await page.locator('.palette-item').first().evaluate((item) => item.classList.contains('active'))) throw Error('The pointer changed the first suggestion');
    await shot('wire-drop');
    await search.fill('upscale');
    await page.keyboard.press('Enter');
    await expectCount(nodes, 3, 'Node added from a wire');
    await expectCount(page.locator('.react-flow__edge'), 2, 'Connection added from a wire');
    await page.waitForTimeout(350); // the view may slide to show the new node
    await dragWire(port('render', 'prompt'), 120, 700);
    await page.getByText('Ask for it each run').click();
    await page.locator('.react-flow__node-graph-input').waitFor();
    await verifyTextBoxConnector();
    await header('clip').click({ button: 'right' });
    await page.getByRole('menu', { name: 'Canvas' }).waitFor();
    await shot('canvas-menu');
    await page.getByRole('menuitem', { name: /^Duplicate/ }).click();
    await expectCount(nodes, 4, 'Duplicate from the menu');
    console.log('✓ a wire dropped on empty canvas adds what fits, and right-click opens a menu');
  }

  /** A new wire has to start from the text box's own connector, which people can see and grab. */
  async function verifyTextBoxConnector() {
    await page.waitForTimeout(350);
    const connector = page.locator('.react-flow__node-graph-input .react-flow__handle');
    const reachable = await connector.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const card = element.closest('.graph-input-node')?.getBoundingClientRect();
      const at = (/** @type {number} */ x) => document.elementFromPoint(x, box.top + box.height / 2) === element;
      const onEdge = Boolean(card) && Math.abs((box.left + box.right) / 2 - (card?.right ?? 0)) < 1.5;
      return { onEdge, inside: at(box.left + 2), outside: at(box.right - 2) };
    });
    if (!reachable.onEdge || !reachable.inside || !reachable.outside) throw Error(`The text box connector can't be reached: ${JSON.stringify(reachable)}`);
    await shot('text-box');
    await dragWire(connector, 900, 640);
    await page.getByPlaceholder('Connect to…').waitFor();
    await page.keyboard.press('Escape');
    console.log('✓ a text box shows its connector, and a wire can be dragged from it');
  }

  /** A download is reviewed first, even with no models at all, and unreadable drives are named. */
  async function verifyMissingModels() {
    const begin = async (/** @type {string} */ models, viewport = desktop) => {
      await open(`empty=1&live=1&local=1&models=${models}`, viewport);
      await page.getByRole('radio', { name: 'Image', exact: true }).click();
      await page.getByRole('textbox', { name: 'Describe what to make' }).fill('A harbour at dawn');
      await button('Get model and generate').waitFor();
    };
    const review = page.locator('.model-install-sheet');
    const note = page.locator('.unread-places');
    await begin('none');
    await expectCount(note, 0, 'Drive note with every drive readable');
    await button('Get model and generate').click();
    await review.waitFor();
    await begin('locked', mobile);
    await note.scrollIntoViewIfNeeded();
    await shot('locked-drives-mobile');
    if (await note.evaluate((element) => element.scrollWidth > element.clientWidth + 1)) throw Error('The drive note overflows on a phone');
    await begin('locked');
    await note.getByText('can’t read Studio Drive and Archive', { exact: false }).waitFor();
    await shot('locked-drives');
    await button('Get model and generate').click();
    await review.locator('.unread-places').waitFor();
    await shot('locked-drives-review');
    await review.getByRole('button', { name: 'Check again', exact: true }).click();
    await page.getByText('Using FLUX 3 Klein').waitFor();
    await page.locator('.app-progress').waitFor();
    await expectCount(review, 0, 'Download review after an installed model turned up');
    await begin('locked');
    await button('Get model and generate').click();
    await review.getByRole('button', { name: 'Check again', exact: true }).click();
    await review.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.waitForTimeout(700);
    await expectCount(review, 0, 'Download review canceled while checking');
    if (await page.getByText('Using FLUX 3 Klein').count()) throw Error('A canceled check still changed the workflow');
    await begin('locked');
    await button('Check again').click();
    await button('Generate').waitFor();
    await expectCount(note, 0, 'Drive note after access was allowed');
    // Coming back from System Settings, or answering the macOS message, is enough.
    await begin('locked');
    await note.waitFor();
    await tell('focus');
    await expectCount(note, 0, 'Drive note after coming back to the window');
    await begin('asking');
    await note.getByText('Make sure the drive is connected', { exact: false }).waitFor();
    await tell('harness:drives-answered');
    await button('Generate').waitFor();
    await expectCount(note, 0, 'Drive note after the macOS message was answered');
    await begin('asking');
    await button('Get model and generate').click();
    await review.waitFor();
    await tell('harness:drives-answered');
    await page.getByText('Using FLUX 3 Klein').waitFor();
    await expectCount(review, 0, 'Download review after the drive answered by itself');
    console.log('✓ missing models are reviewed before downloading, and unreadable drives are named');
  }

  /** Settings opens over the editor, and closing it leaves everything where it was. */
  async function verifySettings() {
    const settings = page.getByRole('dialog', { name: 'Desktop settings' });
    const openSettings = async () => {
      await button('Desktop settings').click();
      await settings.waitFor();
    };
    await open('desktop=slow&local=1&live=1&mode=pro&focus=0');
    await page.getByText('Checking this workflow').waitFor();
    await page.getByText('Loading nodes').waitFor();
    await shot('desktop-loading');
    await tell('harness:catalog');
    await port('render', 'prompt').waitFor();
    const before = await nodes.count();
    await header('render').click();
    await press('d');
    await expectCount(nodes, before + 1, 'Nodes after duplicating');
    const wires = await page.locator('.react-flow__edge').count();
    await tab('App').click();
    await openSettings();
    await shot('settings-over-editor');
    await page.keyboard.press('Escape');
    await expectCount(settings, 0, 'Settings after Escape');
    if (await tab('App').getAttribute('aria-selected') !== 'true') throw Error('Settings changed the open tab');
    await tab('Canvas').click();
    await openSettings();
    await settings.getByRole('button', { name: 'Find tools' }).focus();
    await page.keyboard.press('Backspace');
    await press('a');
    await settings.getByRole('button', { name: 'Save settings' }).click();
    await expectCount(settings, 0, 'Settings after saving');
    // The tools load again in the background, so nothing may blink out meanwhile.
    for (const gone of ['Catalog unavailable', 'Loading nodes', 'Checking this workflow', 'No ports']) {
      if (await page.getByText(gone).count()) throw Error(`Closing Settings showed “${gone}”`);
    }
    await expectCount(nodes, before + 1, 'Nodes after Settings');
    await expectCount(page.locator('.react-flow__edge'), wires, 'Wires after Settings');
    await press('z');
    await expectCount(nodes, before, 'Nodes after undoing an edit from before Settings');
    await press('Shift+z');
    await openSettings();
    await settings.getByRole('textbox', { name: /Workspace folder/ }).fill('/Users/creator/Other');
    await settings.getByRole('button', { name: 'Save settings' }).click();
    await expectCount(settings, 0, 'Settings after changing the folder');
    await port('render', 'prompt').waitFor();
    await expectCount(nodes, before + 1, 'Unsaved nodes after changing the folder');
    // A saved workflow has no recovery copy, so it stays only if the editor does.
    await press('s');
    await page.locator('dialog[open]').waitFor();
    await page.keyboard.press('Enter');
    await expectCount(page.locator('dialog[open]'), 0, 'Save dialog after saving');
    await openSettings();
    await settings.getByRole('button', { name: 'Close settings' }).click();
    await expectCount(settings, 0, 'Settings after closing');
    await expectCount(nodes, before + 1, 'Saved nodes after Settings');
    console.log('✓ Settings opens over the editor and keeps the workflow, tab, and undo history');
  }

  async function verifyFiles() {
    await open('live=1');
    await page.getByRole('button', { name: /^Rename workflow/ }).click();
    await page.getByRole('textbox', { name: 'Workflow name' }).fill('Lamp campaign');
    await page.keyboard.press('Enter');
    await press('s');
    const save = page.getByRole('dialog', { name: 'Save workflow' });
    await save.getByText('workflows/lamp-campaign-2').waitFor(); // the plain name is taken
    await save.getByRole('button', { name: 'Change' }).click();
    await save.getByRole('textbox', { name: 'Location in your workspace' }).fill('workflows/lamp-campaign');
    await save.getByRole('alert').waitFor();
    await save.getByRole('button', { name: 'Replace', exact: true }).waitFor();
    await shot('save-replace');
    await save.getByRole('button', { name: 'Cancel', exact: true }).click();
    await press('s');
    await save.getByRole('textbox', { name: 'Name' }).fill('Night shoot');
    await shot('save-workflow');
    await save.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Unsaved changes').waitFor({ state: 'detached' });
    await press('o');
    await page.getByRole('dialog', { name: 'Open workflow' }).getByText('Night shoot').waitFor();
    await shot('open-workflow');
    await page.getByRole('dialog', { name: 'Open workflow' }).getByText('Harbour loop').click();
    await page.getByRole('button', { name: 'Rename workflow Harbour loop' }).waitFor();
    await header('render').click();
    await press('d');
    await fileMenu('New workflow');
    const guard = page.getByRole('dialog', { name: 'Save your changes?' });
    await guard.waitFor();
    await shot('unsaved-changes');
    await guard.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expectCount(nodes, 3, 'Cancel keeps the workflow');
    console.log('✓ saving avoids and warns about replacing, reopening works, and unsaved work is protected');
  }

  async function verifyAsk() {
    const prompt = page.getByRole('textbox', { name: 'Prompt for render', exact: true });
    const question = page.getByRole('textbox', { name: 'What would you like to change?' });
    await open('local=1');
    await prompt.fill('a red sports car, polished');
    await page.keyboard.press('ControlOrMeta+j');
    await question.fill('Make it moodier and add music');
    await question.press('Enter');
    await page.getByRole('list', { name: 'Suggested changes' }).waitFor();
    if (await prompt.inputValue() !== 'a red sports car, polished') throw Error('Nothing may change before Apply');
    await page.getByText('One suggestion didn’t fit').waitFor();
    await shot('ask-proposal');
    await button('Apply 2 changes').click();
    await expectCount(nodes, 3, 'Applying adds the suggested step');
    if (!(await prompt.inputValue()).includes('rain-soaked')) throw Error('Applying must rewrite the prompt');
    await shot('ask-applied');
    await page.getByRole('complementary', { name: 'Ask for a change' }).getByRole('button', { name: 'Undo' }).click();
    await expectCount(nodes, 2, 'One undo takes the whole change back');
    if (await prompt.inputValue() !== 'a red sports car, polished') throw Error('Undo must keep what was typed before asking');
    await question.fill('Order me a pizza');
    await question.press('Enter');
    await page.getByText('I can’t order a pizza').waitFor();
    if (await button('Apply change').count()) throw Error('An answer without changes has nothing to apply');
    await button('Ask something else').click();
    await question.fill('Please wait');
    await question.press('Enter');
    await button('Stop').click();
    await question.waitFor();
    await question.press('Escape');
    if (await question.count()) throw Error('Escape must close the ask panel');
    await open('');
    if (await button('Ask for a change').count()) throw Error('Asking needs a text model on this computer');
    console.log('✓ asking shows its changes first, applies them as one undo step, and can be stopped');
  }

  async function verifyGallery() {
    await open('empty=1&local=1');
    const gallery = page.getByRole('region', { name: 'Examples' });
    await expectCount(gallery.getByRole('button'), 6, 'Every example the engine can run is offered');
    const broken = await gallery.locator('img').evaluateAll(async (images) => {
      const results = await Promise.all(images.map(async (image) => {
        if (!(image instanceof HTMLImageElement)) return true;
        return image.decode().then(() => false, () => true);
      }));
      return results.filter(Boolean).length;
    });
    if (broken) throw Error('Example pictures must load');
    await gallery.getByRole('button', { name: /Paper boat/ }).click();
    await page.getByRole('dialog', { name: 'Paper boat at dawn' }).getByText('Your models').waitFor();
    await shot('gallery-example');
    await button('Remix').click();
    await expectCount(nodes, 2, 'Remixing builds the workflow behind the example');
    await page.getByText('Ready to run').waitFor();
    await shot('gallery-remix');
    console.log('✓ examples show their results and remix into workflows that are ready to run');
  }

  async function verifyMobile() {
    for (const [name, query] of [['start-screen-mobile', 'empty=1&live=1&local=1'], ['file-menu-mobile', 'live=1'], ['help-mobile', 'live=1']]) {
      await open(query, mobile);
      if (name === 'file-menu-mobile') await button('File').click();
      if (name === 'help-mobile') await button('Shortcuts and tips').click();
      if (name !== 'start-screen-mobile') await page.locator('.menu-list, .help-overlay').first().waitFor();
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) throw Error(`${name} overflows horizontally`);
      for (const panel of await page.locator('.menu-list, .help-overlay').all()) {
        const box = await panel.boundingBox();
        if (!box || box.x < 0 || box.x + box.width > mobile.width) throw Error(`${name} runs off the screen`);
      }
      await shot(name);
    }
    console.log('✓ the start screen, File menu, and help fit a phone');
  }

  const parts = {
    canvas: [verifyStart, verifyAppForm, verifyClipboard, verifyKeyboardMove, verifyWireDrop],
    desktop: [verifyMissingModels, verifySettings],
    files: [verifyFiles, verifyAsk, verifyGallery, verifyMobile],
  };
  for (const verify of parts[part]) await verify();
}
