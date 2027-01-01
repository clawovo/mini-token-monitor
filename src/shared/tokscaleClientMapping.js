'use strict';

// Some Mini Token Monitor rows combine multiple concrete Tokscale clients. Keep
// both subprocess filtering and custom-root expansion on this one mapping so a
// source cannot be counted by a normal scan but silently skipped by an extra
// directory scan.
const TOKSCALE_CLIENT_GROUPS = Object.freeze({
  antigravity: Object.freeze({
    aliases: Object.freeze(['antigravity-cli', 'antigravity-extension']),
    // CLI and extension parse the same *.db format. Hand each custom root to
    // one parser so generations without responseId cannot be counted twice.
    customScanIds: Object.freeze(['antigravity', 'antigravity-cli'])
  }),
  // `devin` is an umbrella id only: tokscale splits the product into the CLI
  // database scanner (devin-cli) and the Desktop ACP-event scanner
  // (devin-desktop), and rejects a bare `devin` --client value. The scan list
  // is therefore the aliases themselves, not `devin` plus the aliases.
  devin: Object.freeze({
    aliases: Object.freeze(['devin-cli', 'devin-desktop']),
    scanIds: Object.freeze(['devin-cli', 'devin-desktop'])
  }),
  // Kilo CLI loads one fixed SQLite database and Tokscale rejects extra roots
  // for it. The combined row can still accept custom Kilo Code task roots.
  kilo: Object.freeze({
    aliases: Object.freeze(['kilocode']),
    customScanIds: Object.freeze(['kilocode'])
  })
});

const TOKSCALE_CLIENT_ALIASES = Object.freeze(Object.fromEntries(
  Object.entries(TOKSCALE_CLIENT_GROUPS).map(([client, group]) => [client, group.aliases])
));

function tokscaleScanClientIds(client) {
  return TOKSCALE_CLIENT_GROUPS[client]?.scanIds || [client, ...(TOKSCALE_CLIENT_GROUPS[client]?.aliases || [])];
}

function tokscaleCustomScanClientIds(client) {
  return TOKSCALE_CLIENT_GROUPS[client]?.customScanIds || tokscaleScanClientIds(client);
}

module.exports = {
  TOKSCALE_CLIENT_ALIASES,
  TOKSCALE_CLIENT_GROUPS,
  tokscaleCustomScanClientIds,
  tokscaleScanClientIds
};
