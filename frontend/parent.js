import { renderReportMarkup } from './report.js';
import { escapeHtml } from './ui.js';

export function createParentView({
  api,
  user,
  mainEl,
  clearStatus,
}) {
  let report = null;
  let inFlight = false;
  let destroyed = false;

  async function loadReport() {
    if (inFlight) return;
    inFlight = true;
    clearStatus();
    mainEl.innerHTML = '<section class="loading-card"><p>Carregando atividades...</p></section>';
    try {
      report = await api.getFamilyReport();
      if (!destroyed) render();
    } catch (err) {
      if (destroyed || err?.status === 401) return;
      mainEl.innerHTML = `
        <section class="panel-card">
          <h1>Não foi possível carregar o relatório</h1>
          <p class="muted-note">${escapeHtml(err.message)}</p>
          <div class="done-actions">
            <button type="button" class="action" id="parent-retry">Tentar novamente</button>
          </div>
        </section>
      `;
      mainEl.querySelector('#parent-retry')?.addEventListener('click', () => loadReport());
    } finally {
      inFlight = false;
    }
  }

  function render() {
    if (!report) return;
    mainEl.innerHTML = `
      <div class="panel-head">
        <div class="row">
          <div>
            <h1>O dia de ${escapeHtml(report.name)}</h1>
            <p>Área do responsável · ${escapeHtml(user.name)}</p>
          </div>
          <button type="button" class="btn-soft" id="refresh-family-report">Atualizar</button>
        </div>
      </div>
      ${renderReportMarkup(report.game)}
    `;

    mainEl.querySelector('#refresh-family-report')?.addEventListener('click', () => loadReport());
  }

  return {
    mount: loadReport,
    destroy() {
      destroyed = true;
    },
  };
}
