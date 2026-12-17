import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectGitHubPages,
  REQUIRED_CI_JOBS,
  REQUIRED_FULL_ENGINE_JOBS,
  REQUIRED_QUALITY_TOOLS_JOBS,
  REQUIRED_TEST_ALL_BROWSER_JOBS,
  evaluateCiRun,
  evaluateFullEngineRun,
  evaluateQualityToolsRun,
  evaluateTestAllBrowsersRun,
  runCli,
  waitForSuccessfulCi,
  waitForSuccessfulFullEngine,
  waitForSuccessfulQualityTools,
  waitForSuccessfulTestAllBrowsers,
} from './release-integrity.mjs';
import { sha } from './release-integrity-fixtures.mjs';

const successfulJobs = () =>
  REQUIRED_CI_JOBS.map((name, index) => ({
    id: index + 1,
    name,
    status: 'completed',
    conclusion: 'success',
  }));
const successfulFullEngineJobs = () =>
  REQUIRED_FULL_ENGINE_JOBS.map((name, index) => ({
    id: index + 1,
    name,
    status: 'completed',
    conclusion: 'success',
  }));
const successfulTestAllBrowserJobs = () =>
  REQUIRED_TEST_ALL_BROWSER_JOBS.map((name, index) => ({
    id: index + 1,
    name,
    status: 'completed',
    conclusion: 'success',
  }));
const successfulQualityToolsJobs = () =>
  REQUIRED_QUALITY_TOOLS_JOBS.map((name, index) => ({
    id: index + 1,
    name,
    status: 'completed',
    conclusion: 'success',
  }));

test('collects every GitHub API page and fails closed at its page bound', async () => {
  const pages = [
    Array.from({ length: 100 }, (_, index) => index),
    Array.from({ length: 100 }, (_, index) => index + 100),
    [200],
  ];
  const seen = await collectGitHubPages(async (page) => pages[page - 1], {
    pageSize: 100,
    maxPages: 4,
  });
  assert.equal(seen.length, 201);
  assert.equal(seen.at(-1), 200);

  await assert.rejects(
    collectGitHubPages(async () => Array(100).fill('job'), {
      pageSize: 100,
      maxPages: 2,
    }),
    /pagination exceeded 2 pages/
  );
});

test('requires one successful CI workflow run for the exact release commit and every matrix leg', () => {
  const run = {
    id: 42,
    name: 'CI',
    path: '.github/workflows/ci.yml',
    event: 'push',
    head_branch: 'main',
    head_sha: sha,
    status: 'completed',
    conclusion: 'success',
  };

  assert.deepEqual(evaluateCiRun({ run, jobs: successfulJobs(), sha }), {
    state: 'success',
    message: `CI run 42 passed all ${REQUIRED_CI_JOBS.length} required jobs for ${sha}.`,
  });

  const requiredSampleJob = REQUIRED_CI_JOBS[REQUIRED_CI_JOBS.length - 1];
  const missingRequiredJob = successfulJobs().filter(
    (job) => job.name !== requiredSampleJob
  );
  assert.deepEqual(evaluateCiRun({ run, jobs: missingRequiredJob, sha }), {
    state: 'failed',
    message: `CI run 42 is missing required job '${requiredSampleJob}'.`,
  });
  assert.equal(
    evaluateCiRun({
      run: { ...run, head_sha: 'f'.repeat(40) },
      jobs: successfulJobs(),
      sha,
    }).state,
    'failed'
  );
  assert.equal(
    evaluateCiRun({
      run: { ...run, conclusion: 'failure' },
      jobs: successfulJobs(),
      sha,
    }).state,
    'failed'
  );
  assert.equal(
    evaluateCiRun({
      run: { ...run, event: 'pull_request', head_branch: 'feature' },
      jobs: successfulJobs(),
      sha,
    }).state,
    'failed'
  );
  assert.deepEqual(
    evaluateCiRun({
      run,
      jobs: [
        ...successfulJobs(),
        {
          name: 'new-required-job',
          status: 'completed',
          conclusion: 'failure',
        },
      ],
      sha,
    }),
    {
      state: 'failed',
      message: "CI run 42 job 'new-required-job' is completed/failure.",
    }
  );
});

test('requires one successful full-engine run for the exact release commit and every required shard', () => {
  const run = {
    id: 84,
    name: 'Full browser-engine suite',
    path: '.github/workflows/full-engine.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: sha,
    status: 'completed',
    conclusion: 'success',
  };

  assert.deepEqual(
    evaluateFullEngineRun({ run, jobs: successfulFullEngineJobs(), sha }),
    {
      state: 'success',
      message: `Full browser-engine suite run 84 passed all ${REQUIRED_FULL_ENGINE_JOBS.length} required jobs for ${sha}.`,
    }
  );

  // Derived from the qualification manifest rather than naming a shard literally: the shard count
  // is a matrix knob (4 -> 8 when full-engine.yml was widened), and a hardcoded 'webkit / shard 4/4'
  // silently rots the moment it moves.
  const droppedJob = REQUIRED_FULL_ENGINE_JOBS[REQUIRED_FULL_ENGINE_JOBS.length - 1];
  const missingShard = successfulFullEngineJobs().filter((job) => job.name !== droppedJob);
  assert.deepEqual(evaluateFullEngineRun({ run, jobs: missingShard, sha }), {
    state: 'failed',
    message: `Full browser-engine suite run 84 is missing required job '${droppedJob}'.`,
  });
  assert.equal(
    evaluateFullEngineRun({
      run: { ...run, head_sha: 'f'.repeat(40) },
      jobs: successfulFullEngineJobs(),
      sha,
    }).state,
    'failed'
  );
  assert.equal(
    evaluateFullEngineRun({
      run: { ...run, event: 'schedule' },
      jobs: successfulFullEngineJobs(),
      sha,
    }).state,
    'failed'
  );
});

test('requires the exact main-branch Test All Browsers run and every Chromium-family browser job', () => {
  assert.deepEqual(REQUIRED_TEST_ALL_BROWSER_JOBS, ['chrome', 'chromium', 'edge']);
  const run = {
    id: 126,
    name: 'Test All Browsers',
    path: '.github/workflows/test-all-browsers.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: sha,
    status: 'completed',
    conclusion: 'success',
  };

  assert.deepEqual(
    evaluateTestAllBrowsersRun({
      run,
      jobs: successfulTestAllBrowserJobs(),
      sha,
    }),
    {
      state: 'success',
      message: `Test All Browsers run 126 passed all ${REQUIRED_TEST_ALL_BROWSER_JOBS.length} required jobs for ${sha}.`,
    }
  );

  const missingBrowser = successfulTestAllBrowserJobs().slice(0, -1);
  assert.deepEqual(
    evaluateTestAllBrowsersRun({ run, jobs: missingBrowser, sha }),
    {
      state: 'failed',
      message: "Test All Browsers run 126 is missing required job 'edge'.",
    }
  );
  const skippedBrowser = successfulTestAllBrowserJobs();
  skippedBrowser.at(-1).conclusion = 'skipped';
  assert.equal(
    evaluateTestAllBrowsersRun({ run, jobs: skippedBrowser, sha }).state,
    'failed'
  );
  for (const mismatchedRun of [
    { ...run, head_sha: 'f'.repeat(40) },
    { ...run, head_branch: 'feature' },
    { ...run, event: 'schedule' },
    { ...run, name: 'Another workflow' },
    { ...run, path: '.github/workflows/another.yml' },
  ]) {
    assert.equal(
      evaluateTestAllBrowsersRun({
        run: mismatchedRun,
        jobs: successfulTestAllBrowserJobs(),
        sha,
      }).state,
      'failed'
    );
  }
});

test('requires one successful dispatched Quality tools run on main for the release commit with all four jobs', () => {
  assert.deepEqual(REQUIRED_QUALITY_TOOLS_JOBS, [
    'A/B benchmark (tachometer)',
    'bundle composition',
    'flake hunt (Chromium)',
    'mutation testing (lyra-map)',
  ]);
  const run = {
    id: 168,
    name: 'Quality tools',
    path: '.github/workflows/quality-tools.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: sha,
    status: 'completed',
    conclusion: 'success',
  };

  assert.deepEqual(evaluateQualityToolsRun({ run, jobs: successfulQualityToolsJobs(), sha }), {
    state: 'success',
    message: `Quality tools run 168 passed all ${REQUIRED_QUALITY_TOOLS_JOBS.length} required jobs for ${sha}.`,
  });

  const withoutBenchmark = successfulQualityToolsJobs().filter((job) => job.name !== 'A/B benchmark (tachometer)');
  assert.deepEqual(evaluateQualityToolsRun({ run, jobs: withoutBenchmark, sha }), {
    state: 'failed',
    message: "Quality tools run 168 is missing required job 'A/B benchmark (tachometer)'.",
  });
  // `ab_benchmark: false` skips the benchmark job: the run is green overall but incomplete, so it cannot qualify.
  const skippedBenchmark = successfulQualityToolsJobs();
  skippedBenchmark[0] = { ...skippedBenchmark[0], conclusion: 'skipped' };
  assert.equal(evaluateQualityToolsRun({ run, jobs: skippedBenchmark, sha }).state, 'failed');
  const failedFlakeHunt = successfulQualityToolsJobs();
  failedFlakeHunt[2] = { ...failedFlakeHunt[2], conclusion: 'failure' };
  assert.equal(evaluateQualityToolsRun({ run: { ...run, conclusion: 'failure' }, jobs: failedFlakeHunt, sha }).state, 'failed');
  assert.equal(
    evaluateQualityToolsRun({ run: { ...run, status: 'in_progress', conclusion: null }, jobs: successfulQualityToolsJobs(), sha }).state,
    'pending',
  );
  for (const mismatchedRun of [
    { ...run, head_sha: 'f'.repeat(40) },
    { ...run, head_branch: 'feature' },
    { ...run, event: 'schedule' },
    { ...run, name: 'Another workflow' },
    { ...run, path: '.github/workflows/another.yml' },
  ]) {
    assert.equal(
      evaluateQualityToolsRun({ run: mismatchedRun, jobs: successfulQualityToolsJobs(), sha }).state,
      'failed',
    );
  }
});

test('waits for a successful exact-SHA Quality tools run and skips a scheduled run of the same commit', async () => {
  const dispatched = {
    id: 168,
    name: 'Quality tools',
    path: '.github/workflows/quality-tools.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: sha,
    status: 'completed',
    conclusion: 'success',
  };
  // A nightly run on the same commit has a higher id and is red; it must not hide the dispatched run.
  const scheduled = { ...dispatched, id: 170, event: 'schedule', conclusion: 'failure' };
  const result = await waitForSuccessfulQualityTools({
    sha,
    listRuns: async () => [dispatched, scheduled],
    listJobs: async () => successfulQualityToolsJobs(),
    delay: async () => {},
  });
  assert.equal(result.run.id, 168);
  await assert.rejects(
    waitForSuccessfulQualityTools({
      sha,
      timeoutMs: 2,
      pollMs: 1,
      listRuns: async () => [scheduled],
      listJobs: async () => successfulQualityToolsJobs(),
      delay: async () => {},
      now: (() => {
        let value = 0;
        return () => value++;
      })(),
    }),
    /Timed out waiting for a successful Quality tools run/,
  );
});

test('waits for a pending exact-SHA CI run without treating the publish check as a dependency', async () => {
  let calls = 0;
  const pendingRun = {
    id: 42,
    name: 'CI',
    path: '.github/workflows/ci.yml',
    event: 'push',
    head_branch: 'main',
    head_sha: sha,
    status: 'in_progress',
    conclusion: null,
  };
  const result = await waitForSuccessfulCi({
    sha,
    timeoutMs: 100,
    pollMs: 1,
    listRuns: async () => {
      calls += 1;
      return [
        {
          ...pendingRun,
          ...(calls > 1 ? { status: 'completed', conclusion: 'success' } : {}),
        },
      ];
    },
    listJobs: async () => successfulJobs(),
    delay: async () => {},
    now: (() => {
      let value = 0;
      return () => value++;
    })(),
  });

  assert.equal(result.run.id, 42);
  assert.equal(calls, 2);
});

test('times out when exact-SHA CI never completes', async () => {
  await assert.rejects(
    waitForSuccessfulCi({
      sha,
      timeoutMs: 2,
      pollMs: 1,
      listRuns: async () => [
        {
          id: 9,
          name: 'CI',
          path: '.github/workflows/ci.yml',
          event: 'push',
          head_branch: 'main',
          head_sha: sha,
          status: 'queued',
          conclusion: null,
        },
      ],
      listJobs: async () => [],
      delay: async () => {},
      now: (() => {
        let value = 0;
        return () => value++;
      })(),
    }),
    /Timed out waiting for a successful CI run/
  );
});

test('waits for a successful exact-SHA full-engine run', async () => {
  const run = {
    id: 84,
    name: 'Full browser-engine suite',
    path: '.github/workflows/full-engine.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: sha,
    status: 'completed',
    conclusion: 'success',
  };
  const result = await waitForSuccessfulFullEngine({
    sha,
    listRuns: async () => [run],
    listJobs: async () => successfulFullEngineJobs(),
    delay: async () => {},
  });
  assert.equal(result.run.id, 84);
});

test('waits for a successful exact-SHA Test All Browsers run', async () => {
  const run = {
    id: 126,
    name: 'Test All Browsers',
    path: '.github/workflows/test-all-browsers.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: sha,
    status: 'completed',
    conclusion: 'success',
  };
  const result = await waitForSuccessfulTestAllBrowsers({
    sha,
    listRuns: async () => [run],
    listJobs: async () => successfulTestAllBrowserJobs(),
    delay: async () => {},
  });
  assert.equal(result.run.id, 126);
});

const releaseRepository = { full_name: 'example/components' };
const releaseCiRun = {
  id: 42,
  name: 'CI',
  path: '.github/workflows/ci.yml',
  event: 'push',
  head_branch: 'main',
  head_sha: sha,
  repository: releaseRepository,
  head_repository: releaseRepository,
  status: 'completed',
  conclusion: 'success',
};

function waitCiWithMockGitHub(t, respond) {
  const savedToken = process.env.GH_TOKEN;
  process.env.GH_TOKEN = 'test-token';
  t.after(() => {
    if (savedToken === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = savedToken;
  });
  t.mock.method(console, 'log', () => {});
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(url.searchParams.get('per_page'), '100');
    return respond(url);
  });
  return runCli([
    'wait-ci', '--repository', releaseRepository.full_name, '--sha', sha,
    '--timeout-seconds', '1', '--poll-seconds', '0.001',
  ]);
}

for (const indexed of [[], [{ ...releaseCiRun, status: 'in_progress', conclusion: null }]]) {
  test(`CI discovery uses recent workflow pages when the SHA index ${indexed.length ? 'lags' : 'is empty'}`, async (t) => {
    const calls = [];
    const nonqualifying = [
      { head_repository: { full_name: 'fork/components' } },
      { repository: { full_name: 'other/components' } },
      { head_repository: null },
      { head_sha: 'f'.repeat(40) },
      { head_branch: 'feature' },
      { event: 'pull_request' },
      { path: '.github/workflows/other.yml' },
      { name: 'Different workflow' },
    ].map((fields, id) => ({ ...releaseCiRun, id: 50 + id, ...fields }));
    await waitCiWithMockGitHub(t, (url) => {
      const { pathname, searchParams } = url;
      const page = searchParams.get('page');
      calls.push([pathname, searchParams.get('head_sha'), page]);
      if (pathname.endsWith('/jobs')) return Response.json({ jobs: successfulJobs() });
      if (searchParams.has('head_sha')) return Response.json({ workflow_runs: indexed });
      const runs = page === '1' ? Array.from({ length: 100 }, (_, index) =>
        nonqualifying[index % nonqualifying.length]) : [releaseCiRun];
      return Response.json({ workflow_runs: runs });
    });
    const runsPath = '/repos/example/components/actions/workflows/ci.yml/runs';
    assert.deepEqual(calls, [
      [runsPath, sha, '1'],
      [runsPath, null, '1'],
      [runsPath, null, '2'],
      ['/repos/example/components/actions/runs/42/jobs', null, '1'],
    ]);
  });
}

test('CI discovery keeps the SHA-indexed success path and does not consult the fallback', async (t) => {
  await waitCiWithMockGitHub(t, (url) => {
    if (url.pathname.endsWith('/jobs')) return Response.json({ jobs: successfulJobs() });
    assert.equal(url.searchParams.get('head_sha'), sha);
    return Response.json({ workflow_runs: [releaseCiRun] });
  });
});

test('CI discovery bounds the recent scan and propagates GitHub errors', async (t) => {
  const pages = [];
  let indexedCalls = 0;
  await assert.rejects(waitCiWithMockGitHub(t, (url) => {
    if (url.searchParams.has('head_sha')) {
      indexedCalls += 1;
      return indexedCalls === 1
        ? Response.json({ workflow_runs: [] })
        : new Response('API unavailable', { status: 503 });
    }
    pages.push(url.searchParams.get('page'));
    return Response.json({
      workflow_runs: Array(100).fill({ ...releaseCiRun, head_branch: 'other' }),
    });
  }), /GitHub API 503 .*API unavailable/u);
  assert.deepEqual(pages, ['1', '2', '3']);
});

test('CI discovery requires every job when the run is found in the fallback', async (t) => {
  const jobs = successfulJobs();
  const missingJob = jobs.pop();
  let timeReads = 0;
  t.mock.method(Date, 'now', () => timeReads++ < 2 ? 0 : 1001);
  await assert.rejects(waitCiWithMockGitHub(t, (url) => {
    if (url.pathname.endsWith('/jobs')) return Response.json({ jobs });
    if (url.searchParams.has('head_sha')) {
      return Response.json({ workflow_runs: [] });
    }
    return Response.json({ workflow_runs: [releaseCiRun] });
  }), (error) => error.message.includes(`missing required job '${missingJob.name}'`));
});
