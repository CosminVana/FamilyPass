export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (!url.pathname.startsWith('/api/')) {
      if (url.pathname.startsWith('/assets/')) return new Response('Not found', { status: 404 });
      return env.ASSETS.fetch(request);
    }

    const target = new URL(env.API_ORIGIN);
    target.pathname = url.pathname.slice('/api'.length);
    target.search = url.search;

    const headers = new Headers(request.headers);
    const clientIp = request.headers.get('CF-Connecting-IP') ?? '';
    headers.set('X-Forwarded-For', clientIp);
    headers.set('X-Edge-Client-IP', clientIp);
    headers.set('X-Edge-Key', env.EDGE_KEY ?? '');

    return fetch(target, {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
      cache: 'no-store',
    });
  },
};
