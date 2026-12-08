const apiOrigin = process.env.API_ORIGIN?.trim().replace(/\/$/, '');

if (!apiOrigin || !URL.canParse(apiOrigin)) {
  throw new Error('Set API_ORIGIN to the HTTPS origin of the EcoLoop API project.');
}

const api = new URL(apiOrigin);
if (api.protocol !== 'https:' || api.origin !== apiOrigin) {
  throw new Error('API_ORIGIN must be an HTTPS origin without a path, query, fragment or credentials.');
}

export const config = {
  framework: 'vite',
  installCommand: 'cd ../.. && npm ci --include=dev',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [
    { source: '/api/:path*', destination: `${api.origin}/api/:path*` },
    { source: '/((?!api(?:/|$)).*)', destination: '/index.html' },
  ],
};
