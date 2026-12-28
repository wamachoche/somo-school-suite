// Builds docs/openapi.json from the route files, so the list of endpoints
// always matches the code. Run: npm run docs:api  (tests fail if it is stale).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

export function buildSpec(root = new URL('..', import.meta.url).pathname) {
  const files = [
    ['server/app.js', 'system'],
    ...readdirSync(`${root}server/routes`).filter((f) => f.endsWith('.js')).sort().map((f) => [`server/routes/${f}`, f.replace('.js', '')]),
  ];
  const re = /\b(?:app|api)\.(get|post|put|patch|delete)\(\s*(?:\n\s*)?'(\/[^']*)'/g;
  const paths = {};
  for (const [file, tag] of files) {
    const src = readFileSync(`${root}${file}`, 'utf8');
    for (const m of src.matchAll(re)) {
      const method = m[1];
      const path = m[2].replace(/:([A-Za-z0-9_]+)/g, '{$1}');
      const params = [...path.matchAll(/\{([^}]+)\}/g)].map((p) => ({
        name: p[1], in: 'path', required: true, schema: { type: 'string' },
      }));
      paths[path] ||= {};
      paths[path][method] = {
        tags: [tag],
        summary: `${method.toUpperCase()} ${path}`,
        ...(params.length ? { parameters: params } : {}),
        ...(method !== 'get' ? { security: [{ cookie: [], csrf: [] }] } : { security: [{ cookie: [] }] }),
        responses: { 200: { description: 'OK' }, 400: { description: 'Invalid input' }, 401: { description: 'Not signed in' }, 403: { description: 'Not allowed for this role' } },
      };
    }
  }
  // routes/modules.js registers list/create/delete for each module from one helper.
  const modules = readFileSync(`${root}server/routes/modules.js`, 'utf8');
  for (const m of modules.matchAll(/crud\(app, '(\/[^']+)'/g)) {
    for (const [method, path] of [['get', m[1]], ['post', m[1]], ['delete', `${m[1]}/{id}`]]) {
      paths[path] ||= {};
      paths[path][method] = {
        tags: ['modules'],
        summary: `${method.toUpperCase()} ${path}`,
        ...(method === 'delete' ? { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] } : {}),
        security: method === 'get' ? [{ cookie: [] }] : [{ cookie: [], csrf: [] }],
        responses: { 200: { description: 'OK' }, 400: { description: 'Invalid input' }, 401: { description: 'Not signed in' }, 403: { description: 'Not allowed for this role' } },
      };
    }
  }
  const sorted = Object.fromEntries(Object.keys(paths).sort().map((k) => [k, paths[k]]));
  return {
    openapi: '3.0.3',
    info: {
      title: 'Somo School Suite API',
      version: '1.0.0',
      description: 'Sign in with POST /api/auth/login. The API uses a session cookie; every write also needs the x-csrf-token header (get it from GET /api/auth/csrf). Errors return { error, message }.',
    },
    components: {
      securitySchemes: {
        cookie: { type: 'apiKey', in: 'cookie', name: 'somo_session (named __Host-somo in production)' },
        csrf: { type: 'apiKey', in: 'header', name: 'x-csrf-token' },
      },
    },
    paths: sorted,
  };
}

if (process.argv[1] && process.argv[1].endsWith('openapi.mjs')) {
  const spec = buildSpec();
  writeFileSync(new URL('../docs/openapi.json', import.meta.url), JSON.stringify(spec, null, 2) + '\n');
  console.log(`Wrote docs/openapi.json with ${Object.keys(spec.paths).length} paths.`);
}
