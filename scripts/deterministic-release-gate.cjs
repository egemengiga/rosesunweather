#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..');

function arg(name, argv = process.argv.slice(2)) {
  const prefix = `--${name}=`;
  const value = argv.find(item => item.startsWith(prefix));
  return value ? value.slice(prefix.length) : null;
}

function gitFile(ref, file, repoRoot = REPO_ROOT) {
  if (!/^[0-9A-Za-z._/-]+$/.test(ref)) throw new Error(`gecersiz git ref: ${ref}`);
  return execFileSync('git', ['show', `${ref}:${file}`], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024
  });
}

function loadCommonJs(source, label) {
  const sandbox = {
    module: { exports: {} },
    exports: {},
    console,
    setTimeout,
    clearTimeout
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: label, timeout: 5000 });
  return sandbox.module.exports.RealityCloudV2 || sandbox.module.exports;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function stableOutput(api, item) {
  assert.equal(typeof api.applyObservationToCurrent, 'function',
    'reality-cloud applyObservationToCurrent exportu bulunamadi');
  const output = api.applyObservationToCurrent(
    clone(item.current), clone(item.observation), item.isDay === true);
  return clone({
    cloudCover: output.cloudCover,
    condition: output.condition,
    currentCloudObservation: output.currentCloudObservation || null
  });
}

function runDeterministicReplay({ baseRef, candidateRef, fixturePath, repoRoot = REPO_ROOT }) {
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  if (!Array.isArray(fixture.cases) || fixture.cases.length === 0) {
    throw new Error('fixture cases bos');
  }
  const baseSource = gitFile(baseRef, 'reality-cloud.js', repoRoot);
  const candidateSource = gitFile(candidateRef, 'reality-cloud.js', repoRoot);
  const baseApi = loadCommonJs(baseSource, `${baseRef}:reality-cloud.js`);
  const candidateApi = loadCommonJs(candidateSource, `${candidateRef}:reality-cloud.js`);
  const results = fixture.cases.map(item => {
    if (!item.timestamp || !Number.isFinite(Date.parse(item.timestamp))) {
      throw new Error(`${item.name}: sabit timestamp gecersiz`);
    }
    const base = stableOutput(baseApi, item);
    const candidate = stableOutput(candidateApi, item);
    return {
      name: item.name,
      timestamp: item.timestamp,
      equal: JSON.stringify(base) === JSON.stringify(candidate),
      base,
      candidate
    };
  });
  return {
    fixture: path.resolve(fixturePath),
    baseRef,
    candidateRef,
    baseSourceSha256: crypto.createHash('sha256').update(baseSource).digest('hex'),
    candidateSourceSha256: crypto.createHash('sha256').update(candidateSource).digest('hex'),
    results
  };
}

function releaseDecision({ deterministicResults = [], liveDifferences = [] }) {
  const deterministicRegressions = deterministicResults.filter(item => item.equal !== true);
  return {
    blocker: deterministicRegressions.length > 0,
    deterministicRegressions,
    liveWarnings: liveDifferences.map(item => ({ ...item, releaseBlocker: false }))
  };
}

function main() {
  const baseRef = arg('base-ref');
  const candidateRef = arg('candidate-ref');
  const fixtureArg = arg('fixture');
  if (!baseRef || !candidateRef || !fixtureArg) {
    console.error('Kullanim: node scripts/deterministic-release-gate.cjs ' +
      '--base-ref=<ref> --candidate-ref=<ref> --fixture=<json>');
    process.exit(2);
  }
  const fixturePath = path.resolve(REPO_ROOT, fixtureArg);
  const replay = runDeterministicReplay({ baseRef, candidateRef, fixturePath });
  const decision = releaseDecision({ deterministicResults: replay.results });
  for (const item of replay.results) {
    console.log(`${item.name}: ${item.equal ? 'PASS' : 'FAIL'} ` +
      `(same fixture + timestamp ${item.timestamp})`);
  }
  console.log(`reality-cloud SHA: ${replay.baseSourceSha256} -> ${replay.candidateSourceSha256}`);
  console.log(`ARTAN deterministic regression: ${decision.deterministicRegressions.length}`);
  console.log(`IHLAL deterministic regression: ${decision.deterministicRegressions.length}`);
  if (decision.blocker) process.exit(1);
  console.log(`deterministic replay: PASS (${replay.results.length}/${replay.results.length})`);
}

module.exports = { gitFile, loadCommonJs, runDeterministicReplay, releaseDecision, stableOutput };

if (require.main === module) main();
