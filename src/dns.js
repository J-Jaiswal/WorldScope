'use strict';

const dns = require('node:dns');

const PUBLIC_DNS_SERVERS = ['8.8.8.8', '1.1.1.1'];

/**
 * On Windows, Node's c-ares resolver can default to 127.0.0.1 and fail
 * mongodb+srv:// SRV lookups with ECONNREFUSED. Set public DNS servers only
 * on Windows so Linux environments (GitHub Actions, Vercel) keep system DNS.
 */
function configureWindowsDns(options = {}) {
  const platform = options.platform || process.platform;
  const setServers = options.setServers || ((servers) => dns.setServers(servers));
  if (platform !== 'win32') {
    return false;
  }
  setServers([...PUBLIC_DNS_SERVERS]);
  return true;
}

configureWindowsDns();

module.exports = {
  PUBLIC_DNS_SERVERS,
  configureWindowsDns,
};
