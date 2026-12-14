const configuration = fetch(new URL('./config.json', import.meta.url)).then(response => response.json());
let worker, timer, runId, parentOrigin;
const send = message => { if (parentOrigin) parent.postMessage({ channel: 'qiyan-python', ...message }, parentOrigin); };
function stop(reason = '运行已停止。') {
  clearTimeout(timer); worker?.terminate(); worker = null;
  send({ type: 'done', runId, error: reason, stdout: '', stopped: true });
}
window.addEventListener('message', async event => {
  const { origins } = await configuration;
  if (event.source !== parent || !origins.includes(event.origin) || event.data?.channel !== 'qiyan-python') return;
  parentOrigin = event.origin;
  if (event.data.type === 'hello') { send({ type: 'ready' }); return; }
  if (event.data.type === 'stop') { stop(); return; }
  if (event.data.type !== 'run' || typeof event.data.code !== 'string' || event.data.code.length > 30000) return;
  worker?.terminate(); clearTimeout(timer);
  runId = event.data.runId;
  const current = runId;
  const code = event.data.code;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  send({ type: 'loading', runId });
  timer = setTimeout(() => stop('Python 环境初始化超时，请刷新重试。'), 45000);
  worker.onmessage = message => {
    if (current !== runId) return;
    if (message.data.type === 'loaded') {
      clearTimeout(timer); timer = setTimeout(() => stop('执行超过 8 秒，已终止。请缩小输入或检查循环。'), 8000);
      send({ type: 'running', runId }); worker.postMessage({ code });
    } else if (message.data.type === 'done') {
      clearTimeout(timer); send({ ...message.data, runId }); worker.terminate(); worker = null;
    }
  };
  worker.onerror = event => { clearTimeout(timer); send({ type: 'done', runId, error: event.message || '运行环境初始化失败。', stdout: '' }); worker?.terminate(); worker = null; };
});
