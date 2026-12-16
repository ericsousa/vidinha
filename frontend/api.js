export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function defaultMessageForStatus(status) {
  if (status === 401) return 'Sua sessão terminou. Entre novamente.';
  if (status === 403) return 'Você não tem permissão para acessar esta área.';
  if (status === 409) return 'Os dados mudaram em outro lugar. Atualizando...';
  if (status === 400) return 'Não foi possível concluir a ação. Revise os dados e tente de novo.';
  return 'Não foi possível conectar com o servidor. Tente novamente.';
}

export function createApiClient({ fetchImpl = globalThis.fetch.bind(globalThis), baseUrl = '/api', onUnauthorized = null } = {}) {
  async function request(path, { method = 'GET', body = undefined, suppressUnauthorized = false } = {}) {
    const headers = { Accept: 'application/json' };
    const options = {
      method,
      credentials: 'same-origin',
      headers,
    };

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, options);
    } catch {
      throw new ApiError(0, 'Sem conexão com o servidor no momento. Tente novamente.');
    }

    if (response.status === 204) {
      return null;
    }

    let payload = null;
    const contentType = response.headers?.get?.('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const message = typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : defaultMessageForStatus(response.status);
      const err = new ApiError(response.status, message, payload);
      if (response.status === 401 && !suppressUnauthorized && typeof onUnauthorized === 'function') {
        onUnauthorized(err);
      }
      throw err;
    }

    return payload;
  }

  return {
    login(username, password) {
      return request('/login', {
        method: 'POST',
        body: { username, password },
        suppressUnauthorized: true,
      });
    },
    me({ suppressUnauthorized = true } = {}) {
      return request('/me', { suppressUnauthorized });
    },
    logout() {
      return request('/logout', { method: 'POST', suppressUnauthorized: true });
    },
    getGame() {
      return request('/game');
    },
    postGame(payload) {
      return request('/game', { method: 'POST', body: payload });
    },
    getClasses() {
      return request('/classes');
    },
    createClass(name) {
      return request('/classes', { method: 'POST', body: { name } });
    },
    getClassChildren(classId) {
      return request(`/classes/${encodeURIComponent(classId)}/children`);
    },
    transferChild(classId, childId, targetClassId) {
      return request(`/classes/${encodeURIComponent(classId)}/children/${encodeURIComponent(childId)}`, {
        method: 'PATCH',
        body: { targetClassId },
      });
    },
    getChildReport(childId) {
      return request(`/children/${encodeURIComponent(childId)}/report`);
    },
    getFamilyReport() {
      return request('/family/report');
    },
  };
}
