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
    return html`<lr-live-chat style=${frameStyle} mode="browser" show-metrics .catalog=${liveDashboardCatalog} .transport=${transport}
      .examples=${['Show the weather in Paris this week']}></lr-live-chat>`;
  },
};
