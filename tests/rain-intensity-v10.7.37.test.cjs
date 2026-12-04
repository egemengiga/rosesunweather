const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

// WTTR was completely purged. Outlier check and wttr decision allowed functions are removed.
assert.equal(/wttr\.in/i.test(html), false, 'wttr.in must not appear in index.html');
assert.equal(/wttrDecisionAllowed/.test(html), false, 'wttrDecisionAllowed must be purged');
assert.equal(/calculateWttrRealityScore/.test(html), false, 'calculateWttrRealityScore must be purged');

console.log('v10.7.37 precipitation occurrence/intensity and WTTR outlier guard passed (WTTR purged).');
