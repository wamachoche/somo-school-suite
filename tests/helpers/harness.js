// A small signed-in client for API tests. Pass a function that returns the app.
export function makeClientFactory(getApp) {
  return function newClient() {
    const state = { cookies: new Map(), csrf: '' };
    const keep = (res) => {
      const setCookie = res.headers['set-cookie'];
      const lines = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
      for (const line of lines) {
        const [pair] = line.split(';');
        const at = pair.indexOf('=');
        const name = pair.slice(0, at);
        const value = decodeURIComponent(pair.slice(at + 1));
        if (/max-age=0/i.test(line)) state.cookies.delete(name);
        else state.cookies.set(name, value);
      }
      state.csrf = state.cookies.get('somo_csrf') || state.csrf;
    };
    return {
      state,
      async req(method, url, payload) {
        const app = getApp();
        if (!['GET', 'HEAD'].includes(method) && !state.csrf) {
          keep(await app.inject({ method: 'GET', url: '/api/auth/csrf', headers: {} }));
        }
        const headers = {};
        const cookie = [...state.cookies].map(([n, v]) => `${n}=${v}`).join('; ');
        if (cookie) headers.cookie = cookie;
        if (state.csrf) headers['x-csrf-token'] = state.csrf;
        const res = await app.inject({ method, url, payload, headers });
        keep(res);
        let body = null;
        try { body = res.body ? JSON.parse(res.body) : null; } catch { body = res.body; }
        return { status: res.statusCode, body };
      },
      get(url) { return this.req('GET', url); },
      post(url, payload) { return this.req('POST', url, payload); },
      put(url, payload) { return this.req('PUT', url, payload); },
      patch(url, payload) { return this.req('PATCH', url, payload); },
      del(url) { return this.req('DELETE', url); },
    };
  };
}
