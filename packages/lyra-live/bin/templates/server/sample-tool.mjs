// A host tool: the pattern for exposing your own data to the model. The model sees the name,
// description and input schema; `run` gets input already validated against the schema and returns
// JSON the model can turn into a dashboard. Replace the deterministic numbers with a query.
import { defineTool } from '@aceshooting/lyra-live/tools.js';

const TEAMS = ['platform', 'mobile', 'data'];

export const sampleTool = defineTool({
  name: 'get_team_capacity',
  description: 'Weekly planned and available engineering hours for one team (sample data). Use it for capacity, load or staffing questions.',
  inputSchema: {
    type: 'object',
    properties: {
      team: { type: 'string', enum: TEAMS, description: 'Team name.' },
      weeks: { type: 'integer', minimum: 1, maximum: 12, description: 'Number of weeks from this week; default 6.' },
    },
    required: ['team'],
    additionalProperties: false,
  },
  async run({ team, weeks = 6 }) {
    const seed = TEAMS.indexOf(team) + 1;
    const rows = Array.from({ length: weeks }, (_, week) => {
      const available = 160 + ((seed * 37 + week * 11) % 40);
      const planned = Math.round(available * (0.7 + ((seed + week) % 5) * 0.08));
      return { week: `W${week + 1}`, available, planned, load: Math.round((planned / available) * 100) };
    });
    return { team, unit: 'hours', source: 'sample data', rows };
  },
});
