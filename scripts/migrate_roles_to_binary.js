#!/usr/bin/env node
// Retired migration. Its two-role output is incompatible with the current CMS.
console.error('Binary RBAC migration retired. Use scripts/migrate_rbac_roles_and_status.js --help.');
process.exitCode = 1;
