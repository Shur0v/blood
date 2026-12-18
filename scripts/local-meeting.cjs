const { createRequire } = require('node:module');
const { randomBytes } = require('node:crypto');
const http = require('node:http');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const localRequire = createRequire(path.join(root, 'package.json'));
const hostname = '127.0.0.1';
const port = 3189;
const origin = 'http://' + hostname + ':' + port;
process.chdir(root);
process.env.PRESENTATION_PUBLIC_STATS = '1';
process.env.NODE_ENV = 'production';
process.env.NEXT_PUBLIC_BASE_URL = origin;
process.env.NEXT_PUBLIC_SITE_URL = origin;
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.DATABASE_URL =
  'postgresql://presentation_reader:' +
  JSON.parse(
    require('node:fs').readFileSync(path.join(require('node:os').tmpdir(), 'bn2027tools', 'db.json'), 'utf8'),
  ).presentation_reader +
  '@127.0.0.1:55477/bloodnet_presentation';
const { spawnSync } = require('node:child_process');
const tmp = require('node:os').tmpdir();
const pgctl = path.join(
  tmp,
  'bn2027tools',
  'node_modules',
  '@embedded-postgres',
  'windows-x64',
  'native',
  'bin',
  'pg_ctl.exe',
);
const directory = path.join(tmp, 'bn2027pg');
async function start() {
  const ready = await fetch(origin + '/presentation', { signal: AbortSignal.timeout(2000) })
    .then((response) => response.ok)
    .catch(() => false);
  if (ready) {
    console.log('Presentation preview already running at ' + origin + '/presentation');
    return;
  }
  if (!require('node:fs').existsSync(path.join(root, '.next', 'BUILD_ID')))
    throw Error('Build the application first.');
  const status = spawnSync(pgctl, ['-D', directory, 'status'], { windowsHide: true }).status;
  if (status === 3) {
    const result = spawnSync(
      pgctl,
      ['-D', directory, '-l', path.join(tmp, 'bn2027pg.log'), '-o', '-h 127.0.0.1 -p 55477', '-w', 'start'],
      { windowsHide: true },
    );
    if (result.status !== 0) throw Error('Unable to start the local presentation database.');
  } else if (status !== 0) throw Error('Preview database setup not found.');
  const client = new (localRequire('pg').Client)({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query(
      'SELECT count(*) FROM "PresentationAccess" WHERE NOT revoked AND NOT disabled AND expires>now()',
    );
    console.log(result.rows[0].count + ' unexpired grants in the local database');
  } finally {
    await client.end();
  }
  const app = localRequire('next')({ dev: false, hostname, port, dir: root });
  await app.prepare().then(() => {
    const handler = app.getRequestHandler();
    const server = http.createServer((req, res) => {
      const pathname = new URL(req.url, origin).pathname;
      const permitted =
        /^\/(presentation(?:\/(?:corporate|government|fundraising|overview|hospitals))?|api\/presentations\/(?:corporate|government|fundraising|overview|hospitals|session)|_next\/static\/(?:[\w./-]|%5[BbDd])+|exhibition\/[\w.-]+|fonts\/inter\/[\w.-]+|favicon.png|bd-2023.geojson|bd-districts.svg)$/;
      if (
        req.headers.host !== hostname + ':' + port ||
        !permitted.test(pathname) ||
        (!['GET', 'HEAD'].includes(req.method) && pathname !== '/api/presentations/session')
      ) {
        res.writeHead(404);
        res.end();
        return;
      }
      return handler(req, res);
    });
    server.listen(port, hostname, () =>
      console.log('Presentation preview ready at ' + origin + '/presentation'),
    );
  });
}
start().catch((e) => {
  console.error('Local preview unavailable. Verify the isolated database and build.', e.code || '');
  process.exitCode = 1;
});
