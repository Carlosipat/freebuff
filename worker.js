export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const url = new URL(request.url);
    // Never cache the HTML shell: it references hashed asset filenames.
    // Without this, browsers keep an old index.html pointing at deleted
    // asset chunks after a deploy, and the page breaks.
    if (response.headers.get('content-type')?.includes('text/html')) {
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      headers.set('Pragma', 'no-cache');
      headers.set('Expires', '0');
      return new Response(response.body, { status: response.status, headers });
    }
    return response;
  },
};