// Keeps the benchmark scenarios in test/bench.js runnable and reproducible.
// Timings are not checked: they depend on the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, runScenario } from './bench.js';

for(const name of Object.keys(SCENARIOS))
{
  test(`benchmark ${name} runs and replays the same final state`, () => {
    const first = runScenario(name, 3);
    const second = runScenario(name, 3);
    assert.equal(first.agents, SCENARIOS[name].settings.flockSize);
    assert.equal(first.checksum, second.checksum);
    assert.ok(Number.isFinite(first.msPerFrame));
  });
}

// The full-length runs recorded in docs/audit/BOIDS-V1-03.md §5 (CAL-1410):
// no agent is lost (D2/D3, fixed in CAL-1285) and every final state matches.
// A change that is meant to move the simulation updates both together.
const RECORDED = {
  'default-50': '017ff43fba91e341',
  'dense-200': '9537debfa71504a7',
  'species-200': '798e74b84679c41a',
  'turn-box-200': '9d2fb8f3a59a4df0',
  'overlays-200': '48f7dac4ab91f969',
  'stress-1000': 'b55fa070c79b6e78',
};
test('every benchmark keeps all its agents and the recorded final state', () => {
  assert.deepEqual(Object.keys(RECORDED), Object.keys(SCENARIOS));
  for(const [name, checksum] of Object.entries(RECORDED))
  {
    const r = runScenario(name);
    assert.deepEqual([r.lost, r.checksum], [0, checksum], name);
  }
});
