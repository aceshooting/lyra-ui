/** Synthetic OpenAI Responses streams shared by the browser and transport tests. */
export { openAiResponsesTextStream as textStream, openAiResponsesToolStream as toolStream } from '@aceshooting/lyra-live/testing.js';
export const PRIVATE_REASONING = 'opaque-test-reasoning-envelope';

function responseStream(items: { added: object; done: object }[]): string {
  const events: string[] = [];
  const emit = (type: string, fields: object) => {
    events.push(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: events.length, ...fields })}\n\n`);
  };
  const response = { id: 'resp_test', object: 'response', model: 'gpt-4o' };
  emit('response.created', { response: { ...response, status: 'in_progress', output: [] } });
  items.forEach(({ added, done }, output_index) => {
    emit('response.output_item.added', { output_index, item: added });
    emit('response.output_item.done', { output_index, item: done });
  });
  const usage = { input_tokens: 5, input_tokens_details: { cached_tokens: 0 }, output_tokens: 7, total_tokens: 12 };
  emit('response.completed', { response: { ...response, status: 'completed', output: items.map(item => item.done), usage } });
  return events.join('');
}

export function callsStream(calls: { name: string; args: unknown; id: string }[], reasoning = false): string {
  const thought = { type: 'reasoning', id: 'rs_test', summary: [] };
  return responseStream([
    ...(reasoning ? [{ added: thought, done: { ...thought, encrypted_content: PRIVATE_REASONING } }] : []),
    ...calls.map(({ name, args, id }, index) => {
      const call = { type: 'function_call', id: `fc_${index}`, call_id: id, name };
      return {
        added: { ...call, status: 'in_progress', arguments: '' },
        done: { ...call, status: 'completed', arguments: JSON.stringify(args) },
      };
    }),
  ]);
}
