import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createMockServer } from './mock-server.mjs';
import { createDomFromHtml } from './dom-harness.mjs';
import { initApp } from '../app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..');

function createCookieFetch(baseUrl, { onRequest = null } = {}) {
  const jar = new Map();

  return async function cookieFetch(urlPath, options = {}) {
    if (onRequest) onRequest(urlPath, options);
    const fullUrl = urlPath.startsWith('http') ? urlPath : `${baseUrl}${urlPath}`;
    const headers = new Headers(options.headers || {});
    if (jar.size > 0) {
      headers.set('cookie', Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; '));
    }

    const res = await fetch(fullUrl, { ...options, headers });
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);

    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const key = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (!val || /Max-Age=0/i.test(raw)) {
        jar.delete(key);
      } else {
        jar.set(key, val);
      }
    }

    return res;
  };
}

async function flush(ticks = 6) {
  for (let i = 0; i < ticks; i += 1) {
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function mountApp(baseUrl, fetchImpl) {
  const indexHtml = await fs.readFile(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
  const doc = createDomFromHtml(indexHtml);
  const app = initApp({ doc, fetchImpl, baseUrl: '/api' });
  await app.boot();
  return { doc, app };
}

async function loginThroughForm(doc, username, password) {
  doc.querySelector('#login-username').value = username;
  doc.querySelector('#login-password').value = password;
  doc.querySelector('#login-form').dispatchEvent({ type: 'submit' });
  await flush();
}

function setCounterValues(doc, targetPots) {
  // First decrement any pot above its desired value to free coins
  for (const [key, desired] of Object.entries(targetPots)) {
    const row = doc.querySelector(`.counter[data-pot="${key}"]`);
    const minus = row.querySelector('[data-dir="-1"]');
    const valEl = row.querySelector('.counter-val');
    let guard = 0;
    while (Number(valEl.textContent) > desired && guard < 30) {
      minus.click();
      guard += 1;
    }
  }
  // Then increment pots below their desired value
  for (const [key, desired] of Object.entries(targetPots)) {
    const row = doc.querySelector(`.counter[data-pot="${key}"]`);
    const plus = row.querySelector('[data-dir="1"]');
    const valEl = row.querySelector('.counter-val');
    let guard = 0;
    while (Number(valEl.textContent) < desired && guard < 30) {
      plus.click();
      guard += 1;
    }
  }
}

test('Isolamento: arquivos de produção não importam mocks, não contêm senha de teste nem seletor livre', async () => {
  const prodFiles = ['index.html', 'styles.css', 'app.js', 'api.js', 'game.js', 'school.js', 'parent.js', 'report.js', 'ui.js'];
  for (const file of prodFiles) {
    const content = await fs.readFile(path.join(FRONTEND_DIR, file), 'utf8');
    assert.equal(/vidinha-local/i.test(content), false, `${file} não deve conter senha de teste`);
    assert.equal(/mock-server|dom-harness|\/test\//i.test(content), false, `${file} não deve referenciar arquivos de teste`);
    assert.equal(/Trocar perfil|Quem vai entrar/i.test(content), false, `${file} não deve ter seletor livre de perfis`);
  }
});

test('Servidor estático entrega arquivos de produção e bloqueia /test/', async () => {
  const mock = createMockServer();
  const baseUrl = await mock.start();
  try {
    const resIndex = await fetch(`${baseUrl}/`);
    assert.equal(resIndex.status, 200);
    const html = await resIndex.text();
    assert.match(html, /app\.js/);

    const resCss = await fetch(`${baseUrl}/styles.css`);
    assert.equal(resCss.status, 200);

    const resBlocked = await fetch(`${baseUrl}/test/mock-server.mjs`);
    assert.equal(resBlocked.status, 404);
  } finally {
    await mock.stop();
  }
});

test('Login real via API, erro 401 e logout sem seletor livre', async () => {
  const mock = createMockServer();
  const baseUrl = await mock.start();
  try {
    const cookieFetch = createCookieFetch(baseUrl);
    const { doc, app } = await mountApp(baseUrl, cookieFetch);

    assert.equal(app.getUser(), null);
    assert.ok(doc.querySelector('#login-form'), 'deve exibir tela de login sem sessão');

    // Invalid password
    await loginThroughForm(doc, 'lia', 'senha-errada');
    assert.equal(app.getUser(), null);
    assert.equal(doc.querySelector('#login-error').hidden, false);

    // Valid login
    await loginThroughForm(doc, 'lia', 'vidinha-local');
    assert.equal(app.getUser().role, 'child');
    assert.equal(doc.querySelector('#login-form'), null);
    assert.match(doc.querySelector('.welcome h1').textContent, /Oi, Lia!/);

    // Logout
    doc.querySelector('#btn-logout').click();
    await flush();
    assert.equal(app.getUser(), null);
    assert.ok(doc.querySelector('#login-form'), 'logout deve retornar para login');
  } finally {
    await mock.stop();
  }
});

test('Cenários de aceite A1 e A2 completos + redistribuição em shop + reserva + reinício com versão crescente', async () => {
  const mock = createMockServer();
  const baseUrl = await mock.start();
  try {
    const cookieFetch = createCookieFetch(baseUrl);
    const { doc, app } = await mountApp(baseUrl, cookieFetch);
    await loginThroughForm(doc, 'lia', 'vidinha-local');

    // Stage: task
    assert.equal(app.getActiveView().getState().stage, 'task');
    assert.equal(doc.querySelector('#balance-amount').textContent, '0');
    doc.querySelector('#mission-go').click();
    doc.querySelector('#confirm-task').click();
    await flush();

    // Stage: allocate (10 coins earned)
    assert.equal(app.getActiveView().getState().stage, 'allocate');
    assert.equal(doc.querySelector('#balance-amount').textContent, '10');

    // Test validation: need < 3 keeps confirm disabled
    doc.querySelector('#mission-go').click();
    setCounterValues(doc, { save: 4, need: 2, want: 3, give: 1 });
    assert.equal(doc.querySelector('#confirm-allocate').disabled, true, 'não deve confirmar com menos de 3 em Necessário');

    // Allocate initial {2, 3, 1, 4} -> moves to shop, reserve NOT yet spent
    setCounterValues(doc, { save: 2, need: 3, want: 1, give: 4 });
    assert.equal(doc.querySelector('#confirm-allocate').disabled, false);
    doc.querySelector('#confirm-allocate').click();
    await flush();

    let state = app.getActiveView().getState();
    assert.equal(state.stage, 'shop');
    assert.equal(state.spent, 0, 'reserva de 3 moedas não deve virar gasto antes de pagar transporte');

    // Redistribute while in shop to {2, 3, 4, 1}
    doc.querySelector('#btn-allocate').click();
    setCounterValues(doc, { save: 2, need: 3, want: 4, give: 1 });
    doc.querySelector('#confirm-allocate').click();
    await flush();

    state = app.getActiveView().getState();
    assert.equal(state.stage, 'shop');
    assert.deepEqual(state.pots, { save: 2, need: 3, want: 4, give: 1 });

    // Scenario A1: snack = 2, transport = 3, donate = 1
    doc.querySelector('#mission-go').click();
    doc.querySelector('.choice-btn[data-price="2"]').click();
    await flush();

    state = app.getActiveView().getState();
    assert.equal(state.stage, 'transport');
    assert.equal(state.spent, 2);
    assert.equal(state.pots.want, 2);

    doc.querySelector('#mission-go').click();
    doc.querySelector('#confirm-transport').click();
    await flush();

    state = app.getActiveView().getState();
    assert.equal(state.stage, 'donate');
    assert.equal(state.spent, 5);
    assert.equal(state.pots.need, 0);

    doc.querySelector('#mission-go').click();
    doc.querySelector('#confirm-donate').click(); // default 1 when give=1
    await flush();

    state = app.getActiveView().getState();
    assert.equal(state.stage, 'done');
    assert.equal(state.pots.save, 2);
    assert.equal(state.spent, 5);
    assert.equal(state.donated, 1);
    assert.equal(state.pots.need + state.pots.want + state.pots.give, 2);
    const versionAfterA1 = state.version;

    // Restart after done -> version must increase
    doc.querySelector('#summary-restart').click();
    await flush();
    state = app.getActiveView().getState();
    assert.equal(state.stage, 'task');
    assert.ok(state.version > versionAfterA1, 'versão deve crescer ao reiniciar');

    // Scenario A2: 2,3,4,1 -> snack = 4, transport = 3, donate = 0
    doc.querySelector('#mission-go').click();
    doc.querySelector('#confirm-task').click();
    await flush();

    doc.querySelector('#mission-go').click();
    setCounterValues(doc, { save: 2, need: 3, want: 4, give: 1 });
    doc.querySelector('#confirm-allocate').click();
    await flush();

    doc.querySelector('#mission-go').click();
    doc.querySelector('.choice-btn[data-price="4"]').click();
    await flush();

    doc.querySelector('#mission-go').click();
    doc.querySelector('#confirm-transport').click();
    await flush();

    doc.querySelector('#mission-go').click();
    doc.querySelector('#donate-zero').click();
    await flush();

    state = app.getActiveView().getState();
    assert.equal(state.stage, 'done');
    assert.equal(state.pots.save, 2);
    assert.equal(state.spent, 7);
    assert.equal(state.donated, 0);
    assert.equal(state.pots.need + state.pots.want + state.pots.give, 1);
  } finally {
    await mock.stop();
  }
});

test('Duplicidade de toque, retomada após reload e recarga automática em conflito 409', async () => {
  const mock = createMockServer();
  const baseUrl = await mock.start();
  try {
    let postGameCalls = 0;
    const cookieFetch = createCookieFetch(baseUrl, {
      onRequest(urlPath, opts) {
        if (urlPath === '/api/game' && opts.method === 'POST') postGameCalls += 1;
      },
    });

    const { doc, app } = await mountApp(baseUrl, cookieFetch);
    await loginThroughForm(doc, 'lia', 'vidinha-local');

    // Double click protection on task confirmation
    doc.querySelector('#mission-go').click();
    const confirmBtn = doc.querySelector('#confirm-task');
    confirmBtn.click();
    confirmBtn.click();
    await flush();
    assert.equal(postGameCalls, 1, 'toque duplo deve enviar apenas 1 POST /api/game');
    assert.equal(app.getActiveView().getState().stage, 'allocate');

    // Resume after page reload using same session cookie
    const reloaded = await mountApp(baseUrl, cookieFetch);
    assert.equal(reloaded.app.getUser().role, 'child');
    assert.equal(reloaded.app.getActiveView().getState().stage, 'allocate');
    assert.equal(reloaded.doc.querySelector('#balance-amount').textContent, '10');

    // Simulate external version bump on server to trigger 409 conflict
    const serverGame = mock.store.games.get('child-lia');
    serverGame.version += 5;
    serverGame.pots = { save: 3, need: 3, want: 2, give: 2 };
    serverGame.stage = 'shop';

    reloaded.doc.querySelector('#mission-go').click();
    setCounterValues(reloaded.doc, { save: 2, need: 3, want: 4, give: 1 });
    reloaded.doc.querySelector('#confirm-allocate').click();
    await flush();

    // Frontend must auto-reload on 409 and sync to server version/stage
    const synced = reloaded.app.getActiveView().getState();
    assert.equal(synced.version, serverGame.version);
    assert.equal(synced.stage, 'shop');
    assert.equal(reloaded.doc.querySelector('#live-status').hidden, false);
    assert.match(reloaded.doc.querySelector('#live-status').textContent, /versão mais recente/i);
  } finally {
    await mock.stop();
  }
});

test('Escola (criar turma, transferir, relatório individual) e Responsável (somente criança vinculada, mesmo histórico) + anti-XSS', async () => {
  const mock = createMockServer();
  const baseUrl = await mock.start();
  try {
    // 1. Child Lia completes Scenario A1
    const childFetch = createCookieFetch(baseUrl);
    const childSession = await mountApp(baseUrl, childFetch);
    await loginThroughForm(childSession.doc, 'lia', 'vidinha-local');
    childSession.doc.querySelector('#mission-go').click();
    childSession.doc.querySelector('#confirm-task').click();
    await flush();
    childSession.doc.querySelector('#mission-go').click();
    setCounterValues(childSession.doc, { save: 2, need: 3, want: 4, give: 1 });
    childSession.doc.querySelector('#confirm-allocate').click();
    await flush();
    childSession.doc.querySelector('#mission-go').click();
    childSession.doc.querySelector('.choice-btn[data-price="2"]').click();
    await flush();
    childSession.doc.querySelector('#mission-go').click();
    childSession.doc.querySelector('#confirm-transport').click();
    await flush();
    childSession.doc.querySelector('#mission-go').click();
    childSession.doc.querySelector('#confirm-donate').click();
    await flush();

    // 2. School logs in, creates a class (including HTML chars to verify escaping), transfers Lia, and reads Lia's report
    const schoolFetch = createCookieFetch(baseUrl);
    const schoolSession = await mountApp(baseUrl, schoolFetch);
    await loginThroughForm(schoolSession.doc, 'escola', 'vidinha-local');
    assert.equal(schoolSession.app.getUser().role, 'school');

    // Open Lia's report from 3º ano A
    schoolSession.doc.querySelector('[data-report="child-lia"]').click();
    await flush();
    const schoolReportText = schoolSession.doc.querySelector('#app-main').textContent;
    assert.match(schoolReportText, /O dia de Lia/);
    assert.match(schoolReportText, /Dia concluído/);
    assert.match(schoolReportText, /Guardadas\s*2/);
    assert.match(schoolReportText, /Gastas\s*5/);
    assert.match(schoolReportText, /Doadas\s*1/);
    assert.match(schoolReportText, /Disponíveis\s*2/);

    // Return to class list
    schoolSession.doc.querySelector('#back-to-class').click();
    await flush();

    // Create class with potentially dangerous HTML characters (must be escaped, no <script> node)
    const rawClassName = '4º ano <script>x</script>';
    schoolSession.doc.querySelector('#new-class-name').value = rawClassName;
    schoolSession.doc.querySelector('#create-class-form').dispatchEvent({ type: 'submit' });
    await flush();
    assert.equal(schoolSession.doc.querySelector('#app-main script'), null, 'nome da turma deve ser escapado contra XSS');
    assert.equal(schoolSession.doc.querySelectorAll('#school-class-select option').length, 3);

    // Switch back to 3º ano A and transfer Lia to 3º ano B
    const select = schoolSession.doc.querySelector('#school-class-select');
    select.value = 'class-3a';
    select.dispatchEvent({ type: 'change' });
    await flush();

    schoolSession.doc.querySelector('[data-transfer="child-lia"]').click();
    const targetSelect = schoolSession.doc.querySelector('#transfer-target');
    targetSelect.value = 'class-3b';
    schoolSession.doc.querySelector('#confirm-transfer').click();
    await flush();

    // Lia should no longer appear in 3º ano A
    assert.equal(schoolSession.doc.querySelector('[data-report="child-lia"]'), null);
    // Switch to 3º ano B -> Lia is now there
    const selectAfter = schoolSession.doc.querySelector('#school-class-select');
    selectAfter.value = 'class-3b';
    selectAfter.dispatchEvent({ type: 'change' });
    await flush();
    assert.ok(schoolSession.doc.querySelector('[data-report="child-lia"]'), 'Lia deve aparecer na turma de destino');

    // 3. Parent logs in -> sees Lia's exact same report, with NO class or child selector
    const parentFetch = createCookieFetch(baseUrl);
    const parentSession = await mountApp(baseUrl, parentFetch);
    await loginThroughForm(parentSession.doc, 'familia', 'vidinha-local');
    assert.equal(parentSession.app.getUser().role, 'parent');
    assert.equal(parentSession.doc.querySelector('select'), null, 'responsável nunca escolhe ID ou turma');
    const parentText = parentSession.doc.querySelector('#app-main').textContent;
    assert.match(parentText, /O dia de Lia/);
    assert.match(parentText, /Guardadas\s*2/);
    assert.match(parentText, /Gastas\s*5/);
    assert.match(parentText, /Doadas\s*1/);
    assert.match(parentText, /Disponíveis\s*2/);
    assert.match(parentText, /Doou 1 moedinha a um colega/);
  } finally {
    await mock.stop();
  }
});

test('Pular o lanche (price 0), foco acessível no diálogo e encerramento de sessão 401', async () => {
  const mock = createMockServer();
  const baseUrl = await mock.start();
  try {
    const cookieFetch = createCookieFetch(baseUrl);
    const { doc, app } = await mountApp(baseUrl, cookieFetch);
    await loginThroughForm(doc, 'lia', 'vidinha-local');

    // Focus tracking when opening and closing modal
    const missionBtn = doc.querySelector('#mission-go');
    missionBtn.focus();
    missionBtn.click();
    assert.equal(doc.querySelector('#app-dialog').open, true);
    assert.equal(doc.activeElement, doc.querySelector('#confirm-task'));
    doc.querySelector('#dialog-close').click();
    assert.equal(doc.querySelector('#app-dialog').open, false);
    assert.equal(doc.activeElement, missionBtn, 'fechar o modal deve devolver foco ao botão de origem');

    // Advance to shop and choose price = 0 (skip snack)
    missionBtn.click();
    doc.querySelector('#confirm-task').click();
    await flush();

    doc.querySelector('#mission-go').click();
    setCounterValues(doc, { save: 3, need: 3, want: 3, give: 1 });
    doc.querySelector('#confirm-allocate').click();
    await flush();

    doc.querySelector('#mission-go').click();
    doc.querySelector('.choice-btn[data-price="0"]').click();
    await flush();

    const state = app.getActiveView().getState();
    assert.equal(state.stage, 'transport');
    assert.equal(state.snack, 0);
    assert.equal(state.spent, 0);
    assert.equal(state.pots.want, 3);

    // Clear server sessions to simulate expired session (401)
    mock.store.sessions.clear();
    doc.querySelector('#mission-go').click();
    doc.querySelector('#confirm-transport').click();
    await flush();

    assert.equal(app.getUser(), null, '401 durante sessão deve encerrar área logada');
    assert.ok(doc.querySelector('#login-form'), '401 deve exibir tela de login');
    assert.match(doc.querySelector('#live-status').textContent, /sessão terminou/i);
  } finally {
    await mock.stop();
  }
});
