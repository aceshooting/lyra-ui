import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-live/live-chat.js';

const chat = document.querySelector('lr-live-chat');
// Example prompts shown as chips before the first turn. The open-data tools and the sample tool in
// server.mjs can answer all of them.
chat.examples = [
  'Compare this week\'s weather forecast for Paris and Lyon.',
  'Plot GDP per capita for France, Germany and Japan since 2000.',
  'Show the platform team\'s capacity for the next six weeks.',
];
// The server answers 401 when authorize() in server.mjs refuses the request; run your login flow,
// then call chat.retry() to resend the pending prompt.
chat.addEventListener('lr-live-unauthorized', () => {
  console.warn('lyra-live: the server refused the request; see authorize() in server.mjs.');
});
