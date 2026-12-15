// Browser check of the real buy flow with a mock wallet: open the site with a CA set, Buy → connect → $5 → Buy,
// and inspect the transaction the page hands to the wallet. Nothing is sent to the chain.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
const URL = process.env.E2E_URL || 'http://127.0.0.1:5443', PORT = 9951, WALLET = (process.env.BUY_WALLET || '0xd14602c85a25a4e520441c47a97a2c9da63ae1be').toLowerCase()
const dir = fs.mkdtempSync((process.env.TEMP || '/tmp') + '/bt-')
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let t; for (let i = 0; i < 50; i++) { try { t = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break } catch { await sleep(300) } }
const ws = new WebSocket(t.find((x) => x.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r))
let id = 0; const w = new Map(), errs = []
const send = (m, p = {}) => new Promise((r) => { const i = ++id; w.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })) })
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && w.has(d.id)) { w.get(d.id)(d); w.delete(d.id) } if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description) }
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value
await send('Runtime.enable'); await send('Page.enable')
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__sent=[];window.ethereum={isMetaMask:true,request:async({method,params})=>{
  if(method==='eth_requestAccounts'||method==='eth_accounts')return['${WALLET}'];
  if(method==='eth_chainId')return'0x1237';
  if(method==='wallet_switchEthereumChain')return null;
  if(method==='eth_getBalance')return'0x16345785d8a0000';
  if(method==='eth_sendTransaction'){window.__sent.push(params[0]);return'0x'+'ab'.repeat(32)}
  if(method==='eth_getTransactionReceipt')return{status:'0x1',blockNumber:'0x1'};
  if(method==='wallet_watchAsset')return true;
  return null},on(){},removeListener(){}}` })
await send('Page.navigate', { url: URL + '/' }); await sleep(5000)
const step = async (label, js, wait = 1500) => { const v = await ev(js); await sleep(wait); console.log('  ·', label, v ?? '') }
await step('token live on page', `document.getElementById('caShort').textContent`)
await step('open buy sheet', `document.getElementById('navBuy').click(), !!document.querySelector('.bs')`)
await step('connect', `document.querySelector('.bs .go').click(), document.querySelector('.bs .go').textContent`, 2500)
await step('type $5', `(()=>{const i=document.querySelector('.bs input');i.value='5';i.dispatchEvent(new Event('input',{bubbles:true}));return 'ok'})()`, 5000)
await step('quote shown', `document.querySelector('.q-tok').textContent+' · '+document.querySelector('.q-eth').textContent+' · btn: '+document.querySelector('.bs .go').textContent`)
await step('press buy', `document.querySelector('.bs .go').click(),'clicked'`, 6000)
const sent = await ev('JSON.stringify(window.__sent)'), msg = await ev(`document.querySelector('.bs .msg')?.textContent`)
console.log('  · wallet got:', (sent || '').slice(0, 220)); console.log('  · page says:', msg)
const tx = JSON.parse(sent || '[]')[0]
const good = tx && /^0x65050a9b/i.test(tx.to) && /^0x4d819a2a/.test(tx.data) && BigInt(tx.value) > 0n && tx.from?.toLowerCase() === WALLET
console.log(good ? '  ✓ buy flow hands the wallet a correct Pons buy' : '  ✗ buy flow did not produce the expected transaction', errs.length ? 'errors: ' + errs.join(' | ') : '')
ws.close(); ch.kill(); process.exitCode = good ? 0 : 1
