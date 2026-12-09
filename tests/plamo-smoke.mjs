import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { TranslationCache, TranslationService, requestChat } from '../extension/lib/translator.js';

const Core = globalThis.YTAICore;
const baseURL = Core.normalizeBaseURL(process.env.YTAI_LOCAL_API || 'http://127.0.0.1:1234');
assert.ok(Core.isLocalAPI(baseURL), 'This check only connects to a loopback API');
const inventoryResponse = await fetch(new URL('/api/v0/models', baseURL), { signal: AbortSignal.timeout(15000) });
assert.ok(inventoryResponse.ok, 'LM Studio model inventory must be available');
const inventory = await inventoryResponse.json();
const loaded = inventory.data.filter(item => item.type === 'llm' && item.state === 'loaded' && Core.isPLaMoTranslateModel(item.id));
const model = process.env.YTAI_LOCAL_MODEL || loaded[0]?.id;
assert.ok(loaded.some(item => item.id === model), 'Load a PLaMo 3 Translate model first; this script never loads or switches models');
const config = Core.normalizeConfig({ baseURL, model });
const fixture = JSON.parse(await readFile(new URL('./fixtures/hy-passage-fallback.json', import.meta.url), 'utf8'));
const data = {}, rawReplies = [], results = [];
const outputFile = new URL('../artifacts/plamo-adapter-real-model-results.json', import.meta.url);
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
async function save() {
  await writeFile(outputFile, JSON.stringify({ date: new Date().toISOString(), model, results, rawReplies,
    limits: 'Reconstructed dialogue and constructed context examples. This exercises the extension translation module on an already loaded model, not complete real-video playback or a semantic quality benchmark.'
  }, null, 2));
}
const fetcher = async (url, options) => {
  const request = JSON.parse(options.body);
  const ids = [...request.messages[1].content.matchAll(/\[(\d+)\]/g)].map(match => Number(match[1]));
  const started = performance.now();
  const response = await fetch(url, options);
  const body = await response.clone().json();
  rawReplies.push({ ids, request, elapsedMs: Math.round(performance.now() - started), content: body.choices?.[0]?.message?.content,
    finishReason: body.choices?.[0]?.finish_reason, usage: body.usage });
  return response;
};
const service = new TranslationService(new TranslationCache({
  async get(key) { return structuredClone({ [key]: data[key] }); },
  async set(values) { Object.assign(data, structuredClone(values)); }
}), { fetcher });
const signal = () => AbortSignal.timeout(120000);
const connection = await requestChat(config, [{ id: 0, text: 'Hello, world.' }], [], [], signal(), fetcher);
assert.equal(connection.missing.length, 0);
assert.match(connection.translations[0].text, /\p{Script=Han}/u);
results.push({ scenario: 'connection', translation: connection.translations[0].text });
for (const [size, offset] of [[16, 0], [32, 0], [16, 100]]) {
  const lines = fixture.lines.slice(0, size).map(line => ({ ...line, id: line.id + offset }));
  const payload = { videoId: 'contextdemo', trackId: `en:plamo-${size}-${offset}`, videoTitle: fixture.videoTitle,
    lines, context_before: [], context_after: [] };
  const cfg = { ...config, contextBatchSize: size };
  const before = rawReplies.length, started = performance.now();
  const result = await service.translate(cfg, payload, signal());
  const elapsedMs = Math.round(performance.now() - started);
  const repeated = await service.translate(cfg, payload, signal());
  const replies = rawReplies.slice(before);
  const summary = { scenario: `passage-${size}-offset-${offset}`, elapsedMs, translated: result.translations.length, error: result.error,
    requestSizes: replies.map(reply => reply.ids.length), cached: repeated.cached, repeatRequests: repeated.requests,
    translations: result.translations };
  results.push(summary);
  console.log(JSON.stringify({ ...summary, translations: undefined }));
  await save();
  assert.equal(result.error, null);
  assert.deepEqual(result.translations.map(line => line.id), lines.map(line => line.id));
  assert.ok(result.translations.every(line => /[\p{L}\p{N}]/u.test(line.text)), 'No punctuation-only translated fragments');
  assert.ok(replies.every(reply => reply.ids.length >= 2), 'No isolated recovery requests');
  for (const reply of replies) {
    assert.equal(reply.request.temperature, 0);
    assert.equal(reply.request.response_format, undefined);
    const reference = JSON.parse(reply.request.messages[0].content.split('\n---\n')[1]);
    assert.equal(reference.video_title, fixture.videoTitle);
    if (reply.ids.length < size) assert.equal(reference.original_passage, lines.map(line => line.text).join(' '));
  }
  assert.equal(repeated.requests, 0);
  assert.equal(repeated.cached, size);
}
for (const [scenario, context, expected] of [
  ['river', 'We were swimming across a river. The water was cold and the current was strong.', /河|岸/],
  ['finance', 'We needed to deposit some money. The branch was on the far side of the city.', /银行/]
]) {
  const result = await requestChat(config, [{ id: 10, text: 'We finally reached the bank.' }], [context], [], signal(), fetcher);
  const translation = result.translations[0]?.text;
  results.push({ scenario, translation, missing: result.missing.length });
  console.log(JSON.stringify(results.at(-1)));
  await save();
  assert.equal(result.missing.length, 0);
  assert.match(translation, expected);
}
console.log(`PLaMo adapter checks passed on ${model}; raw results: ${outputFile.pathname}`);
