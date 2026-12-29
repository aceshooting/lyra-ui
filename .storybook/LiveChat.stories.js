import { html } from 'lit';
import '@aceshooting/lyra-live/live-chat.js';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { browserTransport, createKeyStorage, scriptedTransport } from '@aceshooting/lyra-live/transports.js';

export default {
  title: 'Companions/Live chat',
  tags: ['!autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Experimental `<lr-live-chat>` from `@aceshooting/lyra-live`. These stories make no network request and use no key: the demo answers from a scripted choice tree, and the browser-mode story runs the real agent loop against a fake local provider that streams canned replies.',
      },
    },
  },
};

const frameStyle = 'display:block;block-size:min(46rem,100dvh);padding:var(--lr-space-m);box-sizing:border-box';

const stat = (id, label, value) => ({ id, type: 'stat', props: { label, value } });
const chart = (id, label, labels, data) => ({ id: `${id}-panel`, type: 'panel', props: { label, span: 'full' }, children: [
  { id, type: 'series-chart', props: { label, type: 'line', labels, datasets: [{ label, data }] } },
] });
const board = (id, children) => ({ id, type: 'board', children });

const STEPS = {
  start: { reply: 'Pick a city to compare this week.', title: 'Weather overview', root: board('board', [{ id: 'kpis', type: 'metric-row', children: [stat('paris', 'Paris high (°C)', 9), stat('lux', 'Luxembourg high (°C)', 6)] }]) },
  paris: { reply: 'Paris stays mild all week.', title: 'Paris this week', root: board('board', [chart('paris-chart', 'Paris high (°C)', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], [9, 8, 10, 11, 9])]) },
  lux: { reply: 'Luxembourg is cooler, warming on Friday.', title: 'Luxembourg this week', root: board('board', [chart('lux-chart', 'Luxembourg high (°C)', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], [5, 6, 4, 6, 8])]) },
  both: { reply: 'Paris runs about three degrees warmer all week.', title: 'Paris and Luxembourg', root: board('board', [{ id: 'kpis', type: 'metric-row', children: [stat('avg-paris', 'Paris average high (°C)', 9.4), stat('avg-lux', 'Luxembourg average high (°C)', 5.8)] }]) },
  rain: { reply: 'Rain is likely on Wednesday in both cities.', title: 'Rain outlook', root: board('board', [{ id: 'kpis', type: 'metric-row', children: [stat('rain-paris', 'Paris rain (mm)', 4), stat('rain-lux', 'Luxembourg rain (mm)', 7)] }]) },
};

const tree = {
  start: 'start',
  steps: {
    start: { id: 'start', choices: [{ id: 'paris', next: 'paris', copy: 'Show Paris' }, { id: 'lux', next: 'lux', copy: 'Show Luxembourg' }] },
    paris: { id: 'paris', choices: [{ id: 'paris-rain', next: 'rain', copy: 'Will it rain?' }, { id: 'paris-both', next: 'both', copy: 'Compare with Luxembourg' }] },
    lux: { id: 'lux', choices: [{ id: 'lux-rain', next: 'rain', copy: 'Will it rain?' }, { id: 'lux-both', next: 'both', copy: 'Compare with Paris' }] },
    rain: { id: 'rain', choices: [] },
    both: { id: 'both', choices: [] },
  },
};

const demoTransport = () => scriptedTransport({
  tree,
  catalog: liveDashboardCatalog,
  thinkMs: 400,
  step: path => {
    const step = STEPS[path.step] ?? STEPS.start;
    return { reply: step.reply, title: step.title, view: { root: step.root } };
  },
});

export const ScriptedDemo = {
  render: () => html`<lr-live-chat style=${frameStyle} .catalog=${liveDashboardCatalog} .transport=${demoTransport()}></lr-live-chat>`,
};

// A fake OpenAI-compatible provider: the first round calls render_dashboard, the next answers in text.
const chunk = body => `data: ${JSON.stringify(body)}\n\n`;
const delta = (value, finish = null) => chunk({ choices: [{ index: 0, delta: value, finish_reason: finish }] });
const usage = chunk({ choices: [], usage: { prompt_tokens: 812, completion_tokens: 96 } });
const toolRound = () => delta({ tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'render_dashboard', arguments: JSON.stringify({ title: 'Paris this week', board: STEPS.paris.root }) } }] })
  + delta({}, 'tool_calls') + usage + 'data: [DONE]\n\n';
const textRound = text => delta({ content: text }) + delta({}, 'stop') + usage + 'data: [DONE]\n\n';

function fakeProviderFetch() {
  let call = 0;
  return async input => {
    const url = String(input instanceof Request ? input.url : input);
    await new Promise(resolve => setTimeout(resolve, 300));
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'model-a' }] });
    const body = call % 2 === 0 ? toolRound() : textRound('Here is the week in Paris: mild, with a peak on Thursday.');
    call += 1;
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
}

export const BrowserModeFakeProvider = {
  render: () => {
    const transport = browserTransport({
      presets: ['ollama'],
      keys: createKeyStorage({ namespace: 'lyra-live-story' }),
      catalog: liveDashboardCatalog,
      fetch: fakeProviderFetch(),
    });
    return html`<lr-live-chat style=${frameStyle} mode="browser" with-metrics .catalog=${liveDashboardCatalog} .transport=${transport}
      .examples=${['Show the weather in Paris this week']}></lr-live-chat>`;
  },
};

const pause = (ms, signal) => new Promise(resolve => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

// Each entry waits for its seconds, then sends its event.
const activityTransport = script => ({
  mode: 'server',
  async *send(request, signal) {
    for (const [seconds, event] of script) {
      await pause(seconds * 1000, signal);
      if (signal.aborted) {
        yield { type: 'error', code: 'aborted' };
        return;
      }
      yield event;
    }
    yield { type: 'done', provider: 'demo', model: 'demo', usage: { input: 812, output: 96 }, usageSource: 'provider', stopReason: 'end' };
  },
});

const call = (id, name, seconds, state = 'done') => [[0.4, { type: 'tool', id, name, state: 'running' }], [seconds, { type: 'tool', id, name, state, ms: seconds * 1000 }]];
const answer = [
  [3, { type: 'text', text: 'Paris stays mild all week, ' }],
  [0.4, { type: 'text', text: 'with a peak of 11 °C on Thursday. ' }],
  [0.4, { type: 'text', text: 'The mail with last week’s report could not be read.' }],
];
const title = text => [2, { type: 'reasoning', text: `${text}\n` }];

const threeTools = [
  title('Working out which days matter'), [4, { type: 'reasoning', text: 'Looking for a forecast\n' }],
  ...call('1', 'search', 9), title('Checking last week for comparison'),
  ...call('2', 'mail', 6, 'error'), title('Going on without the report'),
  ...call('3', 'weather', 8), ...answer,
];
const TOOL_NAMES = ['search', 'open_page', 'open_page', 'weather', 'calendar'];
const thirtyTools = [
  [2, { type: 'reasoning', text: 'The question covers a whole week, so I compare several sources. ' }],
  ...Array.from({ length: 30 }, (_, index) => call(`${index}`, TOOL_NAMES[index % TOOL_NAMES.length], 0.8, index === 12 ? 'error' : 'done')).flat(),
  ...answer,
];

const TOOL_LABELS = { search: 'Search the web', open_page: 'Open page', mail: 'Read mail', weather: 'Weather service', calendar: 'Calendar' };

const activityStory = script => {
  // One transport for both the first render and every change of a control: a new one starts a new conversation.
  const transport = activityTransport(script);
  return {
    args: { activity: 'steps', activityRows: 4, activityReasoningLines: 3, activityAfter: 'collapse', withoutActivityTime: false, hideCalendar: false },
    argTypes: {
      activity: { control: 'inline-radio', options: ['steps', 'line', 'dots', 'none'] },
      activityRows: { control: { type: 'range', min: 1, max: 10 } },
      activityReasoningLines: { control: { type: 'range', min: 0, max: 10 } },
      activityAfter: { control: 'inline-radio', options: ['collapse', 'open', 'hide'] },
      withoutActivityTime: { control: 'boolean' },
      hideCalendar: { control: 'boolean', name: 'toolLabel returns null for the calendar' },
    },
    render: args => {
      return html`<lr-live-chat style=${frameStyle} mode="server" .transport=${transport}
        .examples=${['How is the weather in Paris this week?']}
        .activity=${args.activity} .activityRows=${args.activityRows} .activityReasoningLines=${args.activityReasoningLines}
        .activityAfter=${args.activityAfter} .withoutActivityTime=${args.withoutActivityTime}
        .toolLabel=${name => (args.hideCalendar && name === 'calendar' ? null : TOOL_LABELS[name])}></lr-live-chat>`;
    },
  };
};

/** Send the example question: 40 seconds with three tools, one of which fails. */
export const ActivityThreeTools = activityStory(threeTools);

/** Send the example question: 30 tool calls, which never take more room than four lines. */
export const ActivityThirtyTools = activityStory(thirtyTools);

const weekBoard = {
  version: '1', catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version }, surfaceId: 'lyra-live', revision: 1,
  root: board('board', [
    { id: 'kpis', type: 'metric-row', children: [stat('high', 'Paris high (°C)', 11), stat('rain', 'Rain (mm)', 4)] },
    ...STEPS.paris.root.children,
  ]),
};
const phoneTransport = {
  ...activityTransport([...call('1', 'search', 3), ...call('2', 'weather', 3), [0.4, { type: 'dashboard', title: 'Paris this week', view: weekBoard }], ...answer.slice(0, 2)]),
  config: async () => ({
    protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server', history: false,
    providers: [{ id: 'demo', label: 'Demo', models: [{ id: 'demo-large', label: 'Demo Large' }, { id: 'demo-small', label: 'Demo Small' }], dataLeavesHost: false }],
  }),
};

/** At the width of a phone: conversation or dashboard above the composer, which stays at the bottom. */
export const NarrowScreen = {
  args: { narrowLayout: 'switch', width: 390 },
  argTypes: {
    narrowLayout: { control: 'inline-radio', options: ['switch', 'stacked'] },
    width: { control: { type: 'range', min: 320, max: 900 } },
  },
  render: ({ narrowLayout, width }) => html`<div style="max-inline-size:${width}px;margin:auto">
    <lr-live-chat style="display:block;block-size:100dvh;padding:var(--lr-space-xs) var(--lr-space-s) var(--lr-space-s);box-sizing:border-box" mode="server"
      .catalog=${liveDashboardCatalog} .transport=${phoneTransport} .narrowLayout=${narrowLayout}
      .examples=${['How is the weather in Paris this week?', 'Will it rain?']} .toolLabel=${name => TOOL_LABELS[name]}></lr-live-chat>
  </div>`,
};
