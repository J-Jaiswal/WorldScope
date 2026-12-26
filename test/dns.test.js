'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PUBLIC_DNS_SERVERS, configureWindowsDns } = require('../src/dns');

test('configureWindowsDns sets public DNS servers on win32 only', () => {
  let calledWith = null;
  const applied = configureWindowsDns({
    platform: 'win32',
    setServers(servers) {
      calledWith = servers;
    },
  });
  assert.equal(applied, true);
  assert.deepEqual(calledWith, PUBLIC_DNS_SERVERS);

  for (const os of ['linux', 'darwin']) {
    let called = false;
    const skipped = configureWindowsDns({
      platform: os,
      setServers() {
        called = true;
      },
    });
    assert.equal(skipped, false);
    assert.equal(called, false);
  }
});
