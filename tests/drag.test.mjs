import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

test('piece styles and dragging preserve chess and click interactions', {
  skip: process.env.CHROMIUM_PATH ? false : 'Set CHROMIUM_PATH to run browser interaction tests',
}, async (t) => {
  const profile = await mkdtemp(join(tmpdir(), 'chess-drag-test-'));
  let vite;
  let browser;
  let socket;
  t.after(async () => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ id: -1, method: 'Browser.close' }));
    }
    socket?.close();
    for (const child of [browser, vite]) {
      if (child?.pid && child.exitCode === null && child.signalCode === null) {
        child.kill();
        await new Promise((resolve) => child.once('exit', resolve));
      }
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--base', '/chess-game/'], { stdio: 'ignore' });
  browser = spawn(process.env.CHROMIUM_PATH, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });
  let spawnError;
  vite.on('error', (error) => { spawnError = error; });
  browser.on('error', (error) => { spawnError = error; });

  let debugPort;
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (spawnError) throw spawnError;
    if (vite.exitCode !== null || browser.exitCode !== null) throw new Error('Browser or Vite exited early');
    try {
      debugPort = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
      if ((await fetch(`http://127.0.0.1:${port}/chess-game/`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await sleep(100);
  }
  assert.ok(ready, 'Browser and Vite should start');
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const state = () => evaluate(`({
    lastMove: document.querySelector('#last-move').textContent,
    status: document.querySelector('#status').textContent,
    inspector: document.querySelector('#inspector-summary').textContent,
    ghost: !!document.querySelector('.drag-piece'),
    source: !!document.querySelector('.drag-source'),
    preview: document.querySelector('#space-preview-label').hidden ? '' : document.querySelector('#space-preview-label').textContent,
    e2: document.querySelector('[data-square=e2]').getAttribute('aria-label'),
    e4: document.querySelector('[data-square=e4]').getAttribute('aria-label'),
    d5: document.querySelector('[data-square=d5]').getAttribute('aria-label'),
  })`);
  const point = (square) => evaluate(`(() => {
    const rect = document.querySelector('[data-square="${square}"]').getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  const mouse = (type, position, buttons = 0) => call('Input.dispatchMouseEvent', {
    type, ...position, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  const clickSquare = async (square) => {
    const position = await point(square);
    await mouse('mouseMoved', position);
    await mouse('mousePressed', position, 1);
    await mouse('mouseReleased', position);
  };
  const beginDrag = async (from, to) => {
    const start = await point(from);
    const end = await point(to);
    await mouse('mouseMoved', start);
    await mouse('mousePressed', start, 1);
    await mouse('mouseMoved', end, 1);
    return end;
  };
  const checkGhost = async (position) => {
    const ghost = await evaluate(`(() => {
      const piece = document.querySelector('.drag-piece');
      const rect = piece.getBoundingClientRect();
      const style = getComputedStyle(piece);
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width: rect.width, height: rect.height, position: style.position, visibility: style.visibility };
    })()`);
    assert.equal(ghost.position, 'fixed');
    assert.equal(ghost.visibility, 'visible');
    assert.ok(ghost.width > 0 && ghost.height > 0);
    assert.ok(Math.abs(ghost.x - position.x) < 1 && Math.abs(ghost.y - position.y) < 1, 'Dragged piece follows the pointer');
  };
  const reset = () => evaluate("document.querySelector('#reset').click()");
  const play = (from, to) => evaluate(`document.querySelector('[data-square="${from}"]').click(); document.querySelector('[data-square="${to}"]').click()`);

  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/chess-game/` });
  for (let i = 0; i < 100; i++) {
    if (await evaluate("document.querySelectorAll('.square').length === 64")) break;
    await sleep(100);
  }

  assert.equal(await evaluate("document.querySelector('#piece-style').value"), 'cburnett');
  await clickSquare('e2');
  for (const style of ['cburnett', 'chessnut', 'fantasy', 'rhosgfx']) {
    await evaluate(`(() => {
      const select = document.querySelector('#piece-style');
      select.value = '${style}';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    for (let i = 0; i < 100; i++) {
      if (await evaluate("[...document.querySelectorAll('.piece-image')].every(image => image.complete && image.naturalWidth > 0)")) break;
      await sleep(50);
    }
    const pieces = await evaluate(`(() => {
      const images = [...document.querySelectorAll('.piece-image')];
      return { count: images.length, loaded: images.every(image => image.complete && image.naturalWidth > 0), urls: images.every(image => image.src.includes('/pieces/${style}/')), selected: document.querySelector('[data-square=e2]').classList.contains('selected') };
    })()`);
    assert.deepEqual(pieces, { count: 32, loaded: true, urls: true, selected: true });
    const destination = await beginDrag('e2', 'e4');
    await checkGhost(destination);
    assert.equal(await evaluate("document.querySelector('.drag-piece') instanceof HTMLImageElement && document.querySelector('.drag-piece').naturalWidth > 0"), true);
    await mouse('mouseMoved', { x: 0, y: 0 }, 1);
    await mouse('mouseReleased', { x: 0, y: 0 });
    assert.equal((await state()).lastMove, 'No moves yet');
  }
  const destination = await beginDrag('e2', 'e4');
  await mouse('mouseReleased', destination);
  assert.equal((await state()).lastMove, 'White moved e4');
  assert.equal(await evaluate("document.querySelector('[data-square=e4] .piece-image').src.includes('/pieces/rhosgfx/wP.svg')"), true);
  await reset();
  assert.equal(await evaluate("document.querySelector('#piece-style').value"), 'rhosgfx');
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/chess-game/?reload=1` });
  for (let i = 0; i < 100; i++) {
    if (await evaluate("location.search === '?reload=1' && document.querySelectorAll('.square').length === 64")) break;
    await sleep(100);
  }
  assert.equal(await evaluate("document.querySelector('#piece-style').value"), 'rhosgfx', 'Piece style persists after reload');
  await evaluate("document.querySelector('#piece-style').value = 'symbols'; document.querySelector('#piece-style').dispatchEvent(new Event('change', { bubbles: true }))");
  assert.equal(await evaluate("document.querySelectorAll('.piece-image').length"), 0);

  await clickSquare('e2');
  assert.equal(await evaluate("document.querySelector('[data-square=e2]').classList.contains('selected')"), true);
  await clickSquare('e4');
  assert.equal((await state()).lastMove, 'White moved e4');

  await reset();
  let end = await beginDrag('e2', 'e4');
  let current = await state();
  assert.equal(current.ghost, true);
  assert.equal(current.source, true);
  assert.equal(current.preview, 'Preview e2 → e4');
  await checkGhost(end);
  const middle = await point('e3');
  await mouse('mouseMoved', middle, 1);
  await checkGhost(middle);
  await mouse('mouseMoved', end, 1);
  await checkGhost(end);
  await mouse('mouseReleased', end);
  current = await state();
  assert.equal(current.lastMove, 'White moved e4');
  assert.match(current.e4, /white p/);
  assert.doesNotMatch(current.e2, /white p/);
  assert.equal(current.inspector, 'Square e4');
  assert.equal(current.ghost, false);
  assert.equal(current.source, false);
  assert.equal(current.preview, '');

  await reset();
  end = await beginDrag('e2', 'e5');
  await mouse('mouseReleased', end);
  current = await state();
  assert.equal(current.lastMove, 'No moves yet');
  assert.match(current.e2, /white p/);
  assert.equal(current.ghost, false);
  assert.equal(current.preview, '');
  await clickSquare('e4');
  assert.equal((await state()).lastMove, 'White moved e4');

  await reset();
  await beginDrag('e2', 'e4');
  await mouse('mouseMoved', { x: 0, y: 0 }, 1);
  await mouse('mouseReleased', { x: 0, y: 0 });
  current = await state();
  assert.equal(current.lastMove, 'No moves yet');
  assert.equal(current.ghost, false);
  assert.equal(current.preview, '');
  await clickSquare('e4');
  assert.equal((await state()).lastMove, 'White moved e4');

  await reset();
  await beginDrag('e2', 'e4');
  await reset();
  current = await state();
  assert.equal(current.lastMove, 'No moves yet');
  assert.equal(current.ghost, false);
  assert.equal(current.preview, '');
  await mouse('mouseReleased', await point('e4'));

  await reset();
  await beginDrag('e2', 'e4');
  await evaluate("document.querySelector('#space-toggle').click()");
  current = await state();
  assert.equal(current.ghost, false);
  assert.equal(current.lastMove, 'No moves yet');
  await mouse('mouseReleased', await point('e4'));
  await evaluate("document.querySelector('#space-toggle').click()");

  await reset();
  end = await beginDrag('e7', 'e5');
  assert.equal((await state()).ghost, false);
  await mouse('mouseReleased', end);
  assert.equal((await state()).lastMove, 'No moves yet');

  await play('e2', 'e4');
  end = await beginDrag('d7', 'd5');
  await mouse('mouseReleased', end);
  assert.equal((await state()).lastMove, 'Black moved d5');
  end = await beginDrag('e4', 'd5');
  await mouse('mouseReleased', end);
  current = await state();
  assert.equal(current.lastMove, 'White moved exd5');
  assert.match(current.d5, /white p/);

  await reset();
  for (const [from, to] of [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6'], ['f1', 'c4'], ['g8', 'f6']]) {
    await play(from, to);
  }
  end = await beginDrag('e1', 'g1');
  await mouse('mouseReleased', end);
  assert.equal((await state()).lastMove, 'White moved O-O');
  assert.match(await evaluate("document.querySelector('[data-square=f1]').getAttribute('aria-label')"), /white r/);

  await reset();
  await evaluate("document.querySelector('[data-square=e2]').focus()");
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  assert.equal(await evaluate("document.querySelector('[data-square=e2]').classList.contains('selected')"), true, 'Keyboard selects the piece');
  await evaluate("document.querySelector('[data-square=e4]').focus()");
  assert.equal(await evaluate("document.activeElement?.dataset.square"), 'e4', 'Keyboard destination is focused');
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  assert.equal((await state()).lastMove, 'White moved e4');

  await reset();
  await evaluate("document.querySelector('#inspect-toggle').click()");
  end = await beginDrag('e2', 'e4');
  assert.equal((await state()).ghost, false);
  await mouse('mouseReleased', end);
  assert.equal((await state()).lastMove, 'No moves yet');
  await clickSquare('e2');
  assert.equal((await state()).inspector, 'Square e2');
  await evaluate("document.querySelector('#inspect-toggle').click()");

  await reset();
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true });
  await evaluate("document.querySelector('#piece-style').value = 'fantasy'; document.querySelector('#piece-style').dispatchEvent(new Event('change', { bubbles: true }))");
  await evaluate("document.querySelector('#board').scrollIntoView({ block: 'center' })");
  const start = await point('e2');
  end = await point('e4');
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...start, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...end, id: 1 }] });
  current = await state();
  assert.equal(current.ghost, true);
  assert.equal(current.preview, 'Preview e2 → e4');
  await checkGhost(end);
  assert.equal(await evaluate("document.querySelector('.drag-piece') instanceof HTMLImageElement && document.querySelector('.drag-piece').naturalWidth > 0"), true);
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  current = await state();
  assert.equal(current.lastMove, 'White moved e4');
  assert.equal(current.ghost, false);

  await reset();
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...start, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...end, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  current = await state();
  assert.equal(current.lastMove, 'No moves yet');
  assert.equal(current.ghost, false);
  assert.equal(current.preview, '');

  await reset();
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...start, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...end, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal((await state()).lastMove, 'White moved e4');
});
