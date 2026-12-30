const eur = { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 };
const eurColumn = { kind: 'number', ...eur };

export const tree = {
  start: 'start',
  steps: {
    start: {
      id: 'start',
      choices: [
        { id: 'sales', next: 'sales', copy: 'Show sales' },
        { id: 'costs', next: 'costs', copy: 'Show costs' },
      ],
    },
    sales: { id: 'sales', choices: [] },
    costs: { id: 'costs', choices: [] },
  },
};

const views = {
  sales: {
    reply: 'Sales reached €420,000 in Q4, up 12% from Q3.',
    title: 'Q4 sales',
    view: {
      root: {
        id: 'sales-board',
        type: 'board',
        children: [
          {
            id: 'sales-metrics',
            type: 'metric-row',
            children: [
              { id: 'sales-total', type: 'stat', props: { label: 'Revenue', value: 420000, format: eur, deltaPercent: 12, goodDirection: 'up' } },
              { id: 'sales-orders', type: 'stat', props: { label: 'Orders', value: 1480, deltaPercent: 8, goodDirection: 'up' } },
            ],
          },
          {
            id: 'sales-chart-panel',
            type: 'panel',
            props: { label: 'Monthly revenue', sublabel: 'Q4 sample data', span: 'full' },
            children: [
              {
                id: 'sales-chart',
                type: 'chart',
                props: {
                  label: 'Monthly revenue',
                  type: 'bar',
                  format: eur,
                  labels: ['Oct', 'Nov', 'Dec'],
                  datasets: [{ label: 'Revenue', data: [125000, 142000, 153000] }],
                  withDataTable: true,
                },
              },
            ],
          },
          {
            id: 'sales-table-panel',
            type: 'panel',
            props: { label: 'By region', span: 'full' },
            children: [
              {
                id: 'sales-table',
                type: 'table',
                props: {
                  caption: 'Sales by region',
                  columns: [
                    { key: 'c0', label: 'Region' },
                    { key: 'c1', label: 'Revenue', format: eurColumn },
                    { key: 'c2', label: 'Orders' },
                  ],
                  rows: [
                    { c0: 'North', c1: 185000, c2: 640 },
                    { c0: 'Central', c1: 140000, c2: 510 },
                    { c0: 'South', c1: 95000, c2: 330 },
                  ],
                },
              },
            ],
          },
        ],
      },
    },
  },
  costs: {
    reply: 'Operating costs totaled €295,000 in Q4, down 4% from Q3.',
    title: 'Q4 costs',
    view: {
      root: {
        id: 'costs-board',
        type: 'board',
        children: [
          {
            id: 'costs-metrics',
            type: 'metric-row',
            children: [
              { id: 'costs-total', type: 'stat', props: { label: 'Operating costs', value: 295000, format: eur, deltaPercent: -4, goodDirection: 'down' } },
              { id: 'costs-margin', type: 'stat', props: { label: 'Gross margin', value: 0.3, format: { style: 'percent', maximumFractionDigits: 0 }, deltaPercent: 3, goodDirection: 'up' } },
            ],
          },
          {
            id: 'costs-chart-panel',
            type: 'panel',
            props: { label: 'Monthly spend', sublabel: 'Q4 sample data', span: 'full' },
            children: [
              {
                id: 'costs-chart',
                type: 'chart',
                props: {
                  label: 'Monthly spend',
                  type: 'line',
                  format: eur,
                  labels: ['Oct', 'Nov', 'Dec'],
                  datasets: [{ label: 'Spend', data: [104000, 98000, 93000] }],
                  withDataTable: true,
                },
              },
            ],
          },
          {
            id: 'costs-table-panel',
            type: 'panel',
            props: { label: 'By department', span: 'full' },
            children: [
              {
                id: 'costs-table',
                type: 'table',
                props: {
                  caption: 'Costs by department',
                  columns: [
                    { key: 'c0', label: 'Department' },
                    { key: 'c1', label: 'Spend', format: eurColumn },
                  ],
                  rows: [
                    { c0: 'Engineering', c1: 145000 },
                    { c0: 'Operations', c1: 92000 },
                    { c0: 'Support', c1: 58000 },
                  ],
                },
              },
            ],
          },
        ],
      },
    },
  },
};

export function step(path) {
  return views[path.step] ?? { reply: '', title: '', view: null };
}
