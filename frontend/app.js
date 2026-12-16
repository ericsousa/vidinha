import { createApiClient } from './api.js';
import { createChildView } from './game.js';
import { createParentView } from './parent.js';
import { createSchoolView } from './school.js';
import { createDialogController, escapeHtml } from './ui.js';

const ROLE_LABELS = {
  child: 'Criança',
  school: 'Escola',
  parent: 'Responsável',
};

export function initApp({ doc = document, fetchImpl = undefined, baseUrl = '/api', api: injectedApi = null } = {}) {
  const shellEl = doc.querySelector('#app-shell');
  const headerActionsEl = doc.querySelector('#header-actions');
  const statusEl = doc.querySelector('#live-status');
  const mainEl = doc.querySelector('#app-main');
  const dialogEl = doc.querySelector('#app-dialog');

  const dialog = createDialogController(dialogEl, doc);

  let currentUser = null;
  let activeView = null;
  let loggingOut = false;

  function clearStatus() {
    statusEl.textContent = '';
    statusEl.className = 'status-banner';
    statusEl.hidden = true;
  }

  function showStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.className = isError ? 'status-banner status-banner--error' : 'status-banner';
    statusEl.hidden = !message;
  }

  function unmountActiveView() {
    if (activeView && typeof activeView.destroy === 'function') {
      activeView.destroy();
    }
    activeView = null;
  }

  function handleUnauthorized() {
    unmountActiveView();
    dialog.close();
    currentUser = null;
    renderLogin('Sua sessão terminou. Entre novamente.');
  }

  const api = injectedApi || createApiClient({
    fetchImpl,
    baseUrl,
    onUnauthorized: handleUnauthorized,
  });

  function setHeaderBalance(amount) {
    const numEl = headerActionsEl.querySelector('#balance-amount');
    if (numEl) {
      numEl.textContent = String(amount);
    }
    const pillEl = headerActionsEl.querySelector('.balance');
    if (pillEl) {
      pillEl.setAttribute('aria-label', `Saldo atual: ${amount} ${amount === 1 ? 'moedinha' : 'moedinhas'}`);
    }
  }

  function renderHeader() {
    if (!currentUser) {
      headerActionsEl.innerHTML = '';
      return;
    }

    const isChild = currentUser.role === 'child';
    const roleLabel = ROLE_LABELS[currentUser.role] || '';

    headerActionsEl.innerHTML = isChild
      ? `
        <div class="balance" aria-label="Saldo atual: 0 moedinhas">
          <span class="coin" aria-hidden="true">★</span>
          <b id="balance-amount">0</b>
          <span class="unit">moedinhas</span>
        </div>
        <button type="button" class="btn-outline" id="btn-logout">Sair</button>
      `
      : `
        <span class="user-pill">${escapeHtml(currentUser.name)} · ${escapeHtml(roleLabel)}</span>
        <button type="button" class="btn-outline" id="btn-logout">Sair</button>
      `;

    headerActionsEl.querySelector('#btn-logout')?.addEventListener('click', handleLogout);
  }

  async function handleLogout() {
    if (loggingOut) return;
    loggingOut = true;
    const btn = headerActionsEl.querySelector('#btn-logout');
    if (btn) btn.disabled = true;

    try {
      await api.logout();
    } catch {
      // Even if session already expired, transition cleanly to login.
    } finally {
      loggingOut = false;
      unmountActiveView();
      dialog.close();
      currentUser = null;
      renderLogin('Você saiu da sua conta.');
    }
  }

  function renderLogin(notice = '') {
    shellEl.className = 'shell shell--panel';
    doc.title = 'Entrar · Vidinha';
    renderHeader();
    if (notice) {
      showStatus(notice);
    } else {
      clearStatus();
    }

    mainEl.innerHTML = `
      <section class="login-wrap" aria-label="Acesso à plataforma">
        <div class="login-card">
          <h1>Entrar na Vidinha</h1>
          <p class="login-sub">Informe seu usuário e senha para acessar sua área.</p>
          <form id="login-form" novalidate>
            <div class="form-field">
              <label for="login-username">Usuário</label>
              <input id="login-username" name="username" type="text" class="text-input" autocomplete="username" required>
            </div>
            <div class="form-field">
              <label for="login-password">Senha</label>
              <input id="login-password" name="password" type="password" class="text-input" autocomplete="current-password" required>
            </div>
            <div id="login-error" class="inline-alert" role="alert" hidden></div>
            <button type="submit" id="login-submit" class="action login-submit">Entrar</button>
          </form>
        </div>
      </section>
    `;

    const form = mainEl.querySelector('#login-form');
    const userInput = mainEl.querySelector('#login-username');
    const passInput = mainEl.querySelector('#login-password');
    const errorEl = mainEl.querySelector('#login-error');
    const submitBtn = mainEl.querySelector('#login-submit');
    let submitting = false;

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (submitting) return;
      const username = userInput.value.trim();
      const password = passInput.value;

      if (!username || !password) {
        errorEl.textContent = 'Preencha usuário e senha para entrar.';
        errorEl.hidden = false;
        return;
      }

      submitting = true;
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
      errorEl.hidden = true;
      errorEl.textContent = '';

      try {
        const user = await api.login(username, password);
        clearStatus();
        await enterSession(user);
      } catch (err) {
        errorEl.textContent = err.status === 401
          ? (err.message || 'Usuário ou senha inválidos.')
          : err.message;
        errorEl.hidden = false;
      } finally {
        submitting = false;
        if (submitBtn.isConnected) {
          submitBtn.disabled = false;
          submitBtn.removeAttribute('aria-busy');
        }
      }
    });
  }

  async function enterSession(user) {
    unmountActiveView();
    dialog.close();
    currentUser = user;
    renderHeader();

    if (user.role === 'child') {
      shellEl.className = 'shell shell--wide';
      doc.title = 'Meu bairro · Vidinha';
      activeView = createChildView({
        api,
        user,
        mainEl,
        dialog,
        setHeaderBalance,
        showStatus,
        clearStatus,
      });
      await activeView.mount();
      return;
    }

    shellEl.className = 'shell shell--panel';
    if (user.role === 'school') {
      doc.title = 'Minhas turmas · Vidinha';
      activeView = createSchoolView({
        api,
        user,
        mainEl,
        dialog,
        showStatus,
        clearStatus,
      });
      await activeView.mount();
      return;
    }

    if (user.role === 'parent') {
      doc.title = 'Área do responsável · Vidinha';
      activeView = createParentView({
        api,
        user,
        mainEl,
        clearStatus,
      });
      await activeView.mount();
      return;
    }

    showStatus('Perfil não reconhecido pela plataforma.', true);
  }

  async function boot() {
    try {
      const user = await api.me({ suppressUnauthorized: true });
      await enterSession(user);
    } catch (err) {
      if (err?.status === 401) {
        renderLogin();
      } else {
        renderLogin();
        showStatus(err?.message || 'Não foi possível verificar sua sessão.', true);
      }
    }
  }

  return {
    boot,
    getUser: () => currentUser,
    getActiveView: () => activeView,
  };
}

if (typeof document !== 'undefined' && document.querySelector('#app-main')) {
  const app = initApp();
  app.boot();
}
