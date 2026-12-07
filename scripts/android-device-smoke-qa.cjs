const assert = require('node:assert/strict');
const fs = require('node:fs');
const [, , mode, record] = process.argv;
const endpoint='http://127.0.0.1:9226/json';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bootTimeout = setTimeout(() => { console.error('WebView test timed out'); process.exit(1); }, 45000);
(async () => {
  const pages = await (await fetch(endpoint)).json();
  const page = pages.find(x => x.url === 'file:///android_asset/www/index.html');
  assert(page, 'Bundled game must be loaded');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.addEventListener('open', ok); ws.addEventListener('error', fail); });
  let seq = 0; const pending = new Map(); const failures = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++seq, {resolve, reject}); ws.send(JSON.stringify({id: seq, method, params}));
  });
  ws.addEventListener('message', ({data}) => {
    const m = JSON.parse(data);
    if (m.id && pending.has(m.id)) {
      const {resolve,reject} = pending.get(m.id); pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    } else if (m.method === 'Page.javascriptDialogOpening') {
      void send('Page.handleJavaScriptDialog',{accept:true});
    } else if (m.method === 'Runtime.exceptionThrown') {
      failures.push(m.params.exceptionDetails.text);
    }
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate',{expression, returnByValue:true, awaitPromise:true});
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const until = async (expr) => {
    for (let i=0; i<35; i++) { const v = await ev(expr); if (v) return v; await sleep(250); }
    throw new Error('Timed out waiting for ' + expr);
  };
  const readSave = () => ev("JSON.parse(window.HHNativeSave.read() ?? 'null')");
  const phase = () => ev("document.querySelector('#phaseMain')?.textContent.trim()");
  const rounds = () => ev("document.querySelector('#round')?.textContent.trim()");
  const queen = () => ev("document.querySelector('#queenIdentity strong')?.textContent.trim()");
  async function tap(selector) {
    const p = await ev('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e)return null;e.scrollIntoView({block:"center",inline:"center"});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width,r.height,innerWidth,innerHeight]})()');
    assert(p && p[2] > 0 && p[3] > 0 && p[0] >= 0 && p[0] < p[4] && p[1] >= 0 && p[1] < p[5], selector+' not visible: '+JSON.stringify(p));
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p[0],y:p[1]}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  try {
    await send('Runtime.enable'); await send('Page.enable');
    await until("document.querySelector('.queen-choice, #phaseMain') !== null");
    if (mode === 'save') {
      assert.equal(await ev("document.querySelectorAll('.queen-choice').length"),12);
      assert.equal(await readSave(),null);
      assert.equal(await ev('document.documentElement.scrollWidth'),await ev('innerWidth'));
      await tap('.queen-choice');
      await until("document.querySelector('#phaseMain')?.textContent.includes('End Transformation')");
      await tap('#phaseMain');
      await until("document.querySelector('#phaseMain')?.textContent.includes('Reveal the Look')");
      assert.equal((await readSave()).phase,'transformation', 'Reveal is not auto-saved');
      await tap('#saveBtn');
      await until("JSON.parse(window.HHNativeSave.read() ?? 'null')?.phase === 'reveal'");
      const saved=await readSave();
      assert.equal(saved.phase,'reveal'); assert.equal(saved.stageRound,1); assert(saved.queen?.id);
      fs.writeFileSync(record,JSON.stringify({saved, phase:await phase(), round:await rounds(), queen:await queen()}));
    } else if (mode === 'verify') {
      const expected=JSON.parse(fs.readFileSync(record,'utf8'));
      assert.deepEqual(await readSave(),expected.saved);
      assert.equal(await phase(),expected.phase); assert.equal(await rounds(),expected.round);
      assert.equal(await queen(),expected.queen);
      console.log('Stored queen, round and phase survived force-stop.');
      // Accept the confirmation in the harness; native modal presentation differs by WebView.
      await ev('window.confirm = () => true; true');
      await tap('#newRunBtn');
      await until("document.querySelectorAll('.queen-choice').length === 12");
      assert.equal(await readSave(),null);
    } else {
      assert.equal(mode,'reset');
      assert.equal(await ev("document.querySelectorAll('.queen-choice').length"),12);
      assert.equal(await readSave(),null);
    }
    assert.deepEqual(failures,[]);
    console.log('WebView '+mode+' verified');
  } finally { ws.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => clearTimeout(bootTimeout));
