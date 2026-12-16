import { renderReportMarkup } from './report.js';
import { escapeHtml, stageBadgeHtml } from './ui.js';

export function createSchoolView({
  api,
  user,
  mainEl,
  dialog,
  showStatus,
  clearStatus,
}) {
  let classes = [];
  let selectedClassId = null;
  let children = [];
  let activeReport = null; // { childId, className, data }
  let inFlight = false;
  let destroyed = false;

  function selectedClass() {
    return classes.find((c) => c.id === selectedClassId) || null;
  }

  async function loadClasses({ preserveSelection = true } = {}) {
    mainEl.innerHTML = '<section class="loading-card"><p>Carregando turmas...</p></section>';
    try {
      const list = await api.getClasses();
      if (destroyed) return;
      classes = Array.isArray(list) ? list : [];
      if (!preserveSelection || !classes.some((c) => c.id === selectedClassId)) {
        selectedClassId = classes[0]?.id ?? null;
      }
      if (selectedClassId) {
        children = await api.getClassChildren(selectedClassId);
      } else {
        children = [];
      }
      if (!destroyed) renderList();
    } catch (err) {
      if (destroyed || err?.status === 401) return;
      renderError('Não foi possível carregar as turmas', err.message, () => loadClasses());
    }
  }

  async function loadChildrenFor(classId) {
    selectedClassId = classId;
    clearStatus();
    try {
      const list = await api.getClassChildren(classId);
      if (destroyed) return;
      children = Array.isArray(list) ? list : [];
      renderList();
    } catch (err) {
      if (destroyed || err?.status === 401) return;
      showStatus(err.message, true);
    }
  }

  async function openChildReport(childId) {
    if (inFlight) return;
    inFlight = true;
    clearStatus();
    mainEl.innerHTML = '<section class="loading-card"><p>Carregando relatório...</p></section>';
    try {
      const data = await api.getChildReport(childId);
      if (destroyed) return;
      activeReport = {
        childId,
        className: selectedClass()?.name || 'Turma',
        data,
      };
      renderChildReport();
    } catch (err) {
      if (destroyed || err?.status === 401) return;
      renderError('Não foi possível abrir o relatório', err.message, () => {
        activeReport = null;
        loadClasses();
      });
    } finally {
      inFlight = false;
    }
  }

  async function handleCreateClass(name) {
    const trimmed = name.trim();
    if (!trimmed) {
      showStatus('Informe um nome para a nova turma.', true);
      return;
    }
    if (inFlight) return;
    inFlight = true;
    clearStatus();
    const submitBtn = mainEl.querySelector('#create-class-submit');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
    }

    try {
      const created = await api.createClass(trimmed);
      if (destroyed) return;
      classes = [...classes, created];
      selectedClassId = created.id;
      children = await api.getClassChildren(created.id);
      if (destroyed) return;
      renderList();
      showStatus(`Turma "${created.name}" criada com sucesso!`);
    } catch (err) {
      if (destroyed || err?.status === 401) return;
      showStatus(err.message, true);
    } finally {
      inFlight = false;
      if (submitBtn && submitBtn.isConnected) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
      }
    }
  }

  function openTransferModal(child) {
    const otherClasses = classes.filter((c) => c.id !== selectedClassId);
    if (!otherClasses.length) return;

    const optionsHtml = otherClasses
      .map((cls) => `<option value="${escapeHtml(cls.id)}">${escapeHtml(cls.name)}</option>`)
      .join('');

    dialog.open({
      title: `Transferir ${child.name}`,
      hint: `Escolha para qual turma da escola deseja transferir ${child.name}.`,
      bodyHtml: `
        <div class="form-field">
          <label for="transfer-target">Turma de destino</label>
          <select id="transfer-target" class="select-input">${optionsHtml}</select>
        </div>
      `,
      actions: [
        {
          id: 'confirm-transfer',
          label: 'Confirmar transferência',
          className: 'action',
          onClick: async (btn) => {
            if (inFlight) return;
            const targetClassId = dialog.bodyEl.querySelector('#transfer-target')?.value;
            if (!targetClassId) return;
            inFlight = true;
            btn.disabled = true;
            btn.setAttribute('aria-busy', 'true');
            dialog.clearError();
            try {
              await api.transferChild(selectedClassId, child.id, targetClassId);
              if (destroyed) return;
              const targetName = classes.find((c) => c.id === targetClassId)?.name || 'nova turma';
              dialog.close();
              children = await api.getClassChildren(selectedClassId);
              if (destroyed) return;
              renderList();
              showStatus(`${child.name} foi transferida(o) para ${targetName}.`);
            } catch (err) {
              if (destroyed || err?.status === 401) return;
              dialog.showError(err.message);
            } finally {
              inFlight = false;
              if (btn.isConnected) {
                btn.disabled = false;
                btn.removeAttribute('aria-busy');
              }
            }
          },
        },
      ],
    });
  }

  function renderError(title, message, onRetry) {
    mainEl.innerHTML = `
      <section class="panel-card">
        <h1>${escapeHtml(title)}</h1>
        <p class="muted-note">${escapeHtml(message)}</p>
        <div class="done-actions">
          <button type="button" class="action" id="school-retry">Voltar e tentar novamente</button>
        </div>
      </section>
    `;
    mainEl.querySelector('#school-retry')?.addEventListener('click', onRetry);
  }

  function renderChildReport() {
    if (!activeReport) return;
    const { childId, className, data } = activeReport;
    mainEl.innerHTML = `
      <button type="button" class="btn-outline back-btn" id="back-to-class">← Voltar à turma</button>
      <div class="panel-head">
        <div class="row">
          <div>
            <h1>O dia de ${escapeHtml(data.name)}</h1>
            <p>${escapeHtml(user.name)} · ${escapeHtml(className)}</p>
          </div>
          <button type="button" class="btn-soft" id="refresh-child-report">Atualizar</button>
        </div>
      </div>
      ${renderReportMarkup(data.game)}
    `;

    mainEl.querySelector('#back-to-class')?.addEventListener('click', () => {
      activeReport = null;
      clearStatus();
      loadChildrenFor(selectedClassId);
    });

    mainEl.querySelector('#refresh-child-report')?.addEventListener('click', () => {
      openChildReport(childId);
    });
  }

  function renderList() {
    const completedCount = children.filter((c) => c.stage === 'done').length;
    const canTransfer = classes.length > 1;

    const classOptionsHtml = classes
      .map((cls) => `<option value="${escapeHtml(cls.id)}" ${cls.id === selectedClassId ? 'selected' : ''}>${escapeHtml(cls.name)}</option>`)
      .join('');

    const childrenHtml = !classes.length
      ? '<p class="muted-note">Nenhuma turma cadastrada ainda. Crie a primeira turma abaixo.</p>'
      : !children.length
        ? '<p class="muted-note">Nenhuma criança nesta turma ainda.</p>'
        : children.map((child) => `
          <div class="line child-row">
            <div class="child-meta">
              <b>${escapeHtml(child.name)}</b>
              ${stageBadgeHtml(child.stage)}
            </div>
            <div class="line-actions">
              ${canTransfer ? `<button type="button" class="btn-outline" data-transfer="${escapeHtml(child.id)}" aria-label="Transferir ${escapeHtml(child.name)} de turma">Transferir</button>` : ''}
              <button type="button" class="btn-soft" data-report="${escapeHtml(child.id)}" aria-label="Ver atividades de ${escapeHtml(child.name)}">Atividades →</button>
            </div>
          </div>
        `).join('');

    mainEl.innerHTML = `
      <div class="panel-head">
        <h1>Minhas turmas</h1>
        <p>${escapeHtml(user.name)} · Gestão escolar</p>
      </div>

      <article class="panel-card">
        <div class="school-toolbar">
          <div class="school-select-wrap">
            ${classes.length ? `
              <select id="school-class-select" class="select-input" aria-label="Selecionar turma">
                ${classOptionsHtml}
              </select>
            ` : '<h2>Turmas</h2>'}
            <button type="button" class="btn-outline" id="refresh-class">Atualizar</button>
          </div>
          ${classes.length ? `<b>${completedCount} de ${children.length} concluíram o dia</b>` : ''}
        </div>

        <div id="school-children-list">
          ${childrenHtml}
        </div>

        <form id="create-class-form" class="create-class-form" novalidate>
          <div class="form-field">
            <label for="new-class-name">Nova turma</label>
            <input id="new-class-name" name="name" type="text" class="text-input" placeholder="Ex.: 4º ano A" autocomplete="off" required>
          </div>
          <button type="submit" id="create-class-submit" class="btn-primary">Criar turma</button>
        </form>
      </article>
    `;

    mainEl.querySelector('#school-class-select')?.addEventListener('change', (ev) => {
      loadChildrenFor(ev.target.value);
    });

    mainEl.querySelector('#refresh-class')?.addEventListener('click', () => {
      if (selectedClassId) {
        loadChildrenFor(selectedClassId);
      } else {
        loadClasses();
      }
    });

    mainEl.querySelectorAll('[data-report]').forEach((btn) => {
      btn.addEventListener('click', () => openChildReport(btn.getAttribute('data-report')));
    });

    mainEl.querySelectorAll('[data-transfer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const childId = btn.getAttribute('data-transfer');
        const child = children.find((c) => c.id === childId);
        if (child) openTransferModal(child);
      });
    });

    mainEl.querySelector('#create-class-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const input = mainEl.querySelector('#new-class-name');
      handleCreateClass(input?.value || '');
    });
  }

  return {
    mount: () => loadClasses({ preserveSelection: false }),
    destroy() {
      destroyed = true;
    },
  };
}
