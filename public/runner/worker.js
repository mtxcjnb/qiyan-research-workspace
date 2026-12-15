import { loadPyodide } from './runtime/pyodide.mjs';
let stdout = '', stderr = '';
try {
  const pyodide = await loadPyodide({ indexURL: new URL('./runtime/', import.meta.url).href,
    stdout: text => { stdout = (stdout + text + '\n').slice(0, 20000); },
    stderr: text => { stderr = (stderr + text + '\n').slice(0, 10000); },
    stdin: () => { throw new Error('当前浏览器运行环境不支持交互式 input()，请直接在代码里设置输入。'); }
  });
  postMessage({ type: 'loaded' });
  onmessage = async event => {
    stdout = ''; stderr = '';
    const start = performance.now();
    try {
      await pyodide.runPythonAsync(event.data.code);
      postMessage({ type: 'done', stdout, stderr, elapsed: Math.round(performance.now() - start), error: '' });
    } catch (error) {
      postMessage({ type: 'done', stdout, stderr, elapsed: Math.round(performance.now() - start), error: String(error.message).slice(0, 10000) });
    }
  };
} catch (error) { postMessage({ type: 'done', stdout, error: `初始化失败：${error.message}` }); }
