import '@aceshooting/lyra-ui/theme.css';

// The element (and the agent loop, providers and generated-view engine behind it) is a separate chunk
// that loads after the first paint, so the page shell appears before the heavy code arrives.
async function start() {
  await import('@aceshooting/lyra-live/live-chat.js');
  const chat = document.querySelector('lr-live-chat');
  // The providers offered in the key dialog. Hosted ones need the visitor's API key; ollama, vllm and
  // custom are OpenAI-compatible servers the visitor runs, where the key is optional (see README.md).
  chat.providers = ['anthropic', 'openai', 'mistral', 'gemini', 'ovh', 'ollama', 'vllm', 'custom'];
  // Prefix of the storage entries that hold the keys; give each app on one origin its own.
  chat.storageNamespace = 'lyra-live-starter';
  // Example prompts shown as chips before the first turn.
  chat.examples = [
    'Summarize the pros and cons of three database options as a comparison table.',
    'Draft a project status dashboard with milestones, risks and a burndown.',
    'Plot a sample monthly revenue series and highlight the best quarter.',
  ];
}

requestAnimationFrame(() => setTimeout(() => void start(), 0));
