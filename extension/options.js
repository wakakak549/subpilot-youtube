const Core = globalThis.YTAICore;
const UI = globalThis.YTAIUI;
const form = document.getElementById('configForm');
form.inert = true;
const valueFields = ['baseURL', 'apiKey', 'model', 'apiFormat', 'targetLang', 'reasoningEffort', 'requestTimeoutSeconds', 'prefetchSeconds', 'batchSize', 'contextBatchSize', 'originalFont', 'translatedFont'];
document.getElementById('batchSize').max = Core.MAX_BATCH_SIZE;
document.getElementById('prefetchSeconds').max = Core.MAX_PREFETCH_SECONDS;
document.getElementById('contextBatchSize').max = Core.MAX_CONTEXT_BATCH_SIZE;
document.getElementById('contextBatchCustom').max = Core.MAX_CONTEXT_BATCH_SIZE;

function readConfig() {
  const cfg = Object.fromEntries(valueFields.map(key => [key, document.getElementById(key).value]));
  // The number field is the editable source of truth. The range input mirrors
  // it for quick adjustment, but reading only the range would silently discard
  // a custom value when the form is saved.
  const customContextBatch = document.getElementById('contextBatchCustom').value;
  cfg.contextBatchSize = customContextBatch === '' ? cfg.contextBatchSize : customContextBatch;
  cfg.enabled = document.getElementById('enabled').checked;
  cfg.structuredOutput = document.getElementById('structuredOutput').checked;
  cfg.useContext = document.getElementById('useContext').checked;
  cfg.viewMode = form.querySelector('[name="viewMode"]:checked')?.value || 'bilingual';
  return Core.normalizeConfig(cfg);
}
function updateOutputs() {
  for (const key of ['originalFont', 'translatedFont', 'prefetchSeconds']) {
    document.getElementById(key + 'Value').textContent = document.getElementById(key).value + (key === 'prefetchSeconds' ? ' 秒' : ' px');
  }
  const contextValue = document.getElementById('contextBatchCustom').value || document.getElementById('contextBatchSize').value;
  document.getElementById('contextBatchSizeValue').textContent = contextValue + ' 条';
  const contextual = document.getElementById('useContext').checked;
  for (const key of ['prefetchSeconds', 'batchSize']) document.getElementById(key).disabled = contextual;
  document.getElementById('ordinaryPrefetch').setAttribute('aria-disabled', String(contextual));
  const model = document.getElementById('model').value;
  const plamo = Core.isPLaMoTranslateModel(model), hy = Core.isHyMTModel(model);
  for (const key of ['structuredOutput', 'reasoningEffort']) document.getElementById(key).disabled = plamo || hy;
  const help = document.getElementById('modelHelp');
  help.hidden = !plamo && !hy;
  help.textContent = plamo ? '已启用 PLaMo Translate 专用适配：自动指定目标语言，整批字幕翻译，无需严格 JSON 输出。' :
    hy ? '已启用 Hy-MT2 专用适配：使用纯文本翻译和推荐采样参数，无需严格 JSON 输出。' : '';
  document.getElementById('modelDocs').href = plamo ? 'https://huggingface.co/pfnet/plamo-3-translate-2b-GGUF' :
    hy ? 'https://huggingface.co/tencent/Hy-MT2-7B-GGUF' : 'https://github.com/wakakak549/subpilot-youtube#configure-your-api';
}
function syncContextBatch(source) {
  const value = Core.clamp(source.value, 1, Core.MAX_CONTEXT_BATCH_SIZE, Core.DEFAULTS.contextBatchSize);
  const slider = document.getElementById('contextBatchSize');
  const custom = document.getElementById('contextBatchCustom');
  if (source.id === 'contextBatchSize') custom.value = value;
  else if (source.value !== '') { custom.value = value; slider.value = value; }
  updateOutputs();
}
function fillConfig(cfg) {
  for (const key of valueFields) {
    const element = document.getElementById(key);
    if (element.tagName === 'SELECT' && !Array.from(element.options).some(option => option.value === cfg[key])) element.add(new Option(cfg[key], cfg[key]));
    element.value = cfg[key];
  }
  document.getElementById('enabled').checked = cfg.enabled;
  document.getElementById('structuredOutput').checked = cfg.structuredOutput;
  document.getElementById('useContext').checked = cfg.useContext;
  document.getElementById('contextBatchCustom').value = cfg.contextBatchSize;
  form.querySelector(`[name="viewMode"][value="${cfg.viewMode}"]`).checked = true;
  updateOutputs();
}
async function updateCache() {
  const { stats } = await UI.request({ type: 'CACHE_STATS' });
  document.getElementById('cacheStats').textContent = `${stats.entries} 条译文 · ${(stats.bytes / 1024 / 1024).toFixed(2)} MB / 3 MB`;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = document.getElementById('save');
  try {
    const cfg = readConfig();
    const permission = UI.grant(cfg.baseURL);
    UI.busy(button, true);
    await permission;
    const response = await UI.request({ type: 'SAVE_CONFIG', config: cfg });
    fillConfig({ ...cfg, ...response.config });
    UI.notice('配置已保存', 'success');
  } catch (error) { UI.notice(error.message, 'error'); }
  finally { UI.busy(button, false); }
});
document.getElementById('test').addEventListener('click', async () => {
  const button = document.getElementById('test');
  try {
    const cfg = readConfig();
    const permission = UI.grant(cfg.baseURL);
    UI.busy(button, true);
    UI.notice('正在连接');
    await permission;
    const response = await UI.request({ type: 'TEST_CONNECTION', config: cfg });
    UI.notice('连接成功 · ' + response.sample, 'success');
  } catch (error) { UI.notice(error.message, 'error'); }
  finally { UI.busy(button, false); }
});
document.getElementById('loadModels').addEventListener('click', async event => {
  const button = event.currentTarget;
  try {
    const cfg = readConfig();
    const permission = UI.grant(cfg.baseURL);
    UI.busy(button, true);
    UI.notice('正在获取模型');
    await permission;
    const response = await UI.request({ type: 'LIST_MODELS', config: cfg });
    document.getElementById('baseURL').value = cfg.baseURL;
    document.getElementById('modelOptions').replaceChildren(...response.models.map(model => new Option(model, model)));
    const selected = !response.models.includes(cfg.model);
    if (selected) document.getElementById('model').value = response.models[0];
    updateOutputs();
    UI.notice(`已获取 ${response.models.length} 个模型` + (selected ? ' · 已选择 ' + response.models[0] : ''), 'success');
  } catch (error) { UI.notice(error.message, 'error'); }
  finally { UI.busy(button, false); }
});
document.getElementById('baseURL').addEventListener('input', () => document.getElementById('modelOptions').replaceChildren());
document.getElementById('clearCache').addEventListener('click', async event => {
  const button = event.currentTarget;
  UI.busy(button, true);
  try {
    await UI.request({ type: 'CLEAR_CACHE' });
    await updateCache();
    UI.notice('缓存已清空', 'success');
  } catch (error) { UI.notice(error.message, 'error'); }
  finally { UI.busy(button, false); }
});
document.getElementById('toggleKey').addEventListener('click', event => {
  const input = document.getElementById('apiKey');
  const button = event.currentTarget;
  const reveal = input.type === 'password';
  input.type = reveal ? 'text' : 'password';
  button.title = reveal ? '隐藏密钥' : '显示密钥';
  button.setAttribute('aria-label', button.title);
  const icon = document.createElement('i'); icon.dataset.lucide = reveal ? 'eye-off' : 'eye';
  button.replaceChildren(icon); UI.icons();
});
form.addEventListener('input', updateOutputs);
document.getElementById('contextBatchSize').addEventListener('input', event => syncContextBatch(event.currentTarget));
document.getElementById('contextBatchCustom').addEventListener('input', event => syncContextBatch(event.currentTarget));
UI.icons();
UI.request({ type: 'GET_CONFIG' }).then(response => fillConfig(response.config))
  .catch(error => UI.notice(error.message, 'error')).finally(() => { form.inert = false; });
updateCache().catch(error => UI.notice(error.message, 'error'));
