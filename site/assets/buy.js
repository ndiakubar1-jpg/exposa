// Buy sheet: buy the token from this site with the visitor's own wallet (no Pons sign-in, no captcha).
// The server builds the same Pons buy the Pons page sends; the wallet signs it; tokens land in that wallet.
// Checks the ETH balance itself (the chain's simulation does not), shows official bridge links when ETH is
// short, and offers "add to wallet" afterwards. Pons stays one tap away as the fallback.
;(() => {
  const CHAIN = '0x1237', EXP = 'https://robinhoodchain.blockscout.com', GAS = 200000000000000n // keep ~0.0002 ETH for gas
  // bridge routes listed on docs.robinhood.com/chain/bridging (official page linked too, against look-alike sites)
  const BRIDGES = [
    ['Arbitrum bridge (official, ~10 min)', 'https://portal.arbitrum.io/bridge?destinationChain=robinhood-chain&sourceChain=ethereum'],
    ['Relay (fast)', 'https://relay.link/bridge/robinhood'],
    ['Across (fast)', 'https://across.to/?to=robinhood'],
  ]
  const DOCS = 'https://docs.robinhood.com/chain/bridging/'
  const css = (a) => `
.bs-bg{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.62);backdrop-filter:blur(6px);display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .2s}
.bs-bg.on{opacity:1}
.bs{width:min(460px,100%);max-height:92vh;overflow:auto;background:#090c08;color:#eef2f8;border:1px solid rgba(255,255,255,.1);border-radius:0;padding:22px 20px 26px;font:15px/1.45 Inter,system-ui,-apple-system,'Segoe UI',sans-serif;transform:translateY(24px);transition:transform .25s}
.bs-bg.on .bs{transform:none}
@media (min-width:640px){.bs-bg{align-items:center}}
.bs h3{margin:0;font:400 30px/1 'DM Mono',ui-monospace,monospace;letter-spacing:-.02em}.bs .x{float:right;background:none;border:0;color:#8a9492;font-size:26px;line-height:1;cursor:pointer}
.bs .sub{color:#9aa4a2;font-size:13px;margin:6px 0 16px}
.bs .amt{display:flex;align-items:center;gap:8px;border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:4px 14px}
.bs .amt span{font:600 22px ui-monospace,monospace;color:#8a9492}.bs .amt input{flex:1;min-width:0;background:none;border:0;color:#fff;font:600 26px ui-monospace,monospace;padding:10px 0;outline:none}
.bs .chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 14px}.bs .chips button{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#dfe6e4;border-radius:999px;padding:7px 14px;font:13px ui-monospace,monospace;cursor:pointer}
.bs .row{display:flex;justify-content:space-between;gap:10px;font-size:13px;color:#9aa4a2;padding:3px 0}.bs .row b{color:#eef2f1;font-weight:500;text-align:right}
.bs .box{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:12px 14px;margin:12px 0}
.bs .go{width:100%;height:52px;border:0;border-radius:14px;background:${a};color:#071010;font:600 16px system-ui,sans-serif;cursor:pointer;margin-top:6px}
.bs .go[disabled]{opacity:.45;cursor:default}
.bs .ghost{display:block;width:100%;text-align:center;margin-top:10px;color:#cfd8d6;font-size:14px;text-decoration:none;padding:10px;border:1px solid rgba(255,255,255,.12);border-radius:12px;background:none;cursor:pointer}
.bs .msg{font-size:13px;margin-top:10px;min-height:18px}.bs .msg.err{color:#ff8a7d}.bs .msg.ok{color:${a}}
.bs .warn{border-color:rgba(255,170,90,.35);background:rgba(255,170,90,.07)}
.bs .warn a{display:block;color:#ffd2a6;margin-top:6px;font-size:14px}
.bs .steps{margin:14px 0 0;padding:0 0 0 18px;color:#9aa4a2;font-size:13px}.bs .steps li{margin:4px 0}
.bs a{color:inherit}`
  let open = null
  window.openBuySheet = function (o) {
    if (open) return
    const E = window.ethereum
    const short = (a) => a.slice(0, 6) + '…' + a.slice(-4)
    const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d })
    const ethTxt = (w) => (Number(w) / 1e18).toFixed(5)
    if (!document.getElementById('bs-css')) { const st = document.createElement('style'); st.id = 'bs-css'; st.textContent = css(o.accent || '#2ee6a8'); document.head.append(st) }
    const bg = document.createElement('div'); bg.className = 'bs-bg'
    bg.innerHTML = `<div class="bs" role="dialog" aria-label="Buy $${o.symbol}">
      <button class="x" aria-label="Close">×</button><h3>Buy $${o.symbol}</h3>
      <p class="sub">Pay with ETH on Robinhood Chain. The ${o.symbol} goes straight to your wallet. CA <span title="${o.ca}">${short(o.ca)}</span></p>
      <div class="amt"><span>$</span><input inputmode="decimal" placeholder="10" aria-label="Amount in dollars"></div>
      <div class="chips">${[5, 10, 25, 50, 100].map((v) => `<button data-v="${v}">$${v}</button>`).join('')}</div>
      <div class="slip" style="display:flex;align-items:center;gap:6px;margin:-4px 0 12px;font-size:12px;color:#9aa4b8">Slippage ${[5, 10, 15].map((v) => `<button data-s="${v}" style="border:1px solid rgba(255,255,255,.14);background:${v === 10 ? 'rgba(91,194,54,.2)' : 'none'};color:#dfe6f0;border-radius:999px;padding:4px 10px;font:12px ui-monospace,monospace;cursor:pointer">${v}%</button>`).join('')}<span style="margin-left:4px">· higher = fewer failed buys when it is busy</span></div>
      <div class="box q"><div class="row"><span>You get about</span><b class="q-tok">–</b></div><div class="row"><span>You pay</span><b class="q-eth">–</b></div><div class="row"><span>Minimum (after slippage)</span><b class="q-min">–</b></div><div class="row"><span>Wallet</span><b class="q-w">not connected</b></div></div>
      <div class="box warn need" hidden><b>You need ETH on Robinhood Chain.</b><div class="small" style="font-size:13px;color:#d9c3ad;margin-top:4px">Bridge some ETH first, then come back. Only use these links (from the official Robinhood docs):</div>${BRIDGES.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t} ↗</a>`).join('')}<a href="${DOCS}" target="_blank" rel="noopener">Official bridging guide ↗</a></div>
      <div class="box warn nowallet" hidden><b>No wallet in this browser.</b><div style="font-size:13px;color:#d9c3ad;margin-top:4px">Open this page inside your wallet app, then tap Buy again:</div>
        <a href="https://metamask.app.link/dapp/${location.host}${location.pathname}" target="_blank" rel="noopener">Open in MetaMask ↗</a>
        <a href="https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(location.href)}" target="_blank" rel="noopener">Open in Coinbase Wallet ↗</a>
        <a href="https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(location.href)}" target="_blank" rel="noopener">Open in Trust Wallet ↗</a>
        <div style="font-size:12px;color:#bfa98f;margin-top:8px">On a computer: install MetaMask or Rabby, then reload this page.</div></div>
      <button class="go">${E ? 'Connect wallet' : 'Buy on Pons'}</button>
      <div class="msg"></div>
      <a class="ghost pons" href="${o.ponsUrl}" target="_blank" rel="noopener">or buy on Pons ↗</a>
      <ol class="steps"><li>Have ETH on Robinhood Chain (bridge links appear if you need them).</li><li>Pick an amount and tap Buy. Your wallet shows the exact ETH before you sign.</li><li>Tap "Add to wallet" afterwards so the token shows up.</li></ol>
    </div>`
    document.body.append(bg); requestAnimationFrame(() => bg.classList.add('on')); open = bg
    const $ = (s) => bg.querySelector(s), inp = $('input'), go = $('.go'), msg = (t, c = '') => { $('.msg').className = 'msg ' + c; $('.msg').innerHTML = t }
    const close = () => { bg.classList.remove('on'); setTimeout(() => bg.remove(), 200); open = null }
    $('.x').onclick = close; bg.onclick = (e) => { if (e.target === bg) close() }
    addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); removeEventListener('keydown', esc) } })
    if (!E) { $('.nowallet').hidden = false; $('.pons').hidden = true; go.textContent = 'Buy on Pons instead'; go.onclick = () => window.open(o.ponsUrl, '_blank', 'noopener'); return }
    let acct = '', bal = 0n, quote = null, qt = null, seq = 0, state = 'connect', slip = 10
    bg.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { slip = Number(b.dataset.s); bg.querySelectorAll('[data-s]').forEach((x) => (x.style.background = x === b ? 'rgba(91,194,54,.2)' : 'none')); getQuote() }))
    const toPons = (why) => { state = 'pons'; go.disabled = false; go.textContent = 'Buy on Pons ↗'; go.onclick = () => window.open(o.ponsUrl, '_blank', 'noopener'); msg(why, 'err') }
    if (o.graduated) { toPons('$' + o.symbol + ' graduated off its Pons curve. Pons routes your buy to the new pool.'); $('.pons').hidden = true }
    const ensureChain = async () => { try { await E.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN }] }) } catch (e) { if (e.code === 4902 || /unrecognized|not added|unknown chain/i.test(e.message || '')) await E.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN, chainName: 'Robinhood Chain', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['https://rpc.mainnet.chain.robinhood.com'], blockExplorerUrls: [EXP] }] }); else throw e } }
    const refreshBal = async () => { bal = BigInt(await E.request({ method: 'eth_getBalance', params: [acct, 'latest'] })); $('.q-w').textContent = `${short(acct)} · ${ethTxt(bal)} ETH` }
    const norm = (r) => { const tx = r.tx || { to: r.to, data: r.data, value: r.value }; return { tx, wei: BigInt(tx.value), tokens: r.tokens, min: r.minTokens, failed: r.simulated === false ? (r.simError || 'the buy would fail right now') : null } }
    const getQuote = async () => {
      const usd = Number(inp.value); quote = null; const my = ++seq
      if (!acct) { msg(usd ? 'Connect your wallet to see the exact quote.' : ''); return }
      if (!usd) { ['.q-tok', '.q-eth', '.q-min'].forEach((s) => ($(s).textContent = '–')); go.disabled = true; return }
      msg('pricing…')
      try {
        const r = await fetch(o.quoteUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...o.quoteBody(usd, acct), slipBps: slip * 100 }) })
        const j = await r.json(); if (my !== seq) return; if (!r.ok && /^GRADUATED/.test(j.error || '')) { toPons(j.error.replace(/^GRADUATED: /, '')); return } if (!r.ok) throw new Error(j.error || 'No quote right now.')
        const q = norm(j); quote = q
        $('.q-tok').textContent = `≈ ${fmt(q.tokens)} $${o.symbol}`; $('.q-eth').textContent = `${ethTxt(q.wei)} ETH ($${fmt(usd, 2)})`; $('.q-min').textContent = q.min ? `${fmt(q.min)} $${o.symbol}` : '–'
        const lacks = bal < q.wei + GAS
        $('.need').hidden = !lacks
        if (lacks) { msg(`Not enough ETH: this needs ${ethTxt(q.wei)} ETH plus a little gas, the wallet holds ${ethTxt(bal)} ETH.`, 'err'); go.disabled = true }
        else if (q.failed) { msg('This buy would fail right now: ' + q.failed, 'err'); go.disabled = true }
        else { msg('Checked: this buy goes through.', 'ok'); go.disabled = false }
      } catch (e) {
        if (my !== seq) return
        go.disabled = true
        // a server that simulates the buy refuses a wallet with no ETH: say so plainly and show the bridges
        if (bal < 1000000000000000n) { $('.need').hidden = false; msg(`Not enough ETH on Robinhood Chain: the wallet holds ${ethTxt(bal)} ETH. Bridge some first (links above).`, 'err') }
        else msg(e.message, 'err')
      }
    }
    inp.oninput = () => { clearTimeout(qt); qt = setTimeout(getQuote, 450) }
    bg.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { inp.value = b.dataset.v; getQuote() }))
    const waitReceipt = async (h) => { for (let i = 0; i < 90; i++) { await new Promise((r) => setTimeout(r, 2000)); const r = await E.request({ method: 'eth_getTransactionReceipt', params: [h] }); if (r) return r } return null }
    go.onclick = async () => {
      if (state === 'pons') { window.open(o.ponsUrl, '_blank', 'noopener'); return }
      try {
        if (state === 'connect') {
          go.disabled = true; msg('connecting…')
          ;[acct] = await E.request({ method: 'eth_requestAccounts' }); await ensureChain(); await refreshBal()
          state = 'buy'; go.textContent = `Buy $${o.symbol}`; if (!inp.value) inp.value = '10'; await getQuote(); return
        }
        if (state === 'done') { close(); return }
        await getQuote(); const q = quote; if (!q || go.disabled) return
        go.disabled = true; await ensureChain()
        const [cur] = await E.request({ method: 'eth_accounts' }); if (!cur || cur.toLowerCase() !== acct.toLowerCase()) throw new Error('The wallet account changed. Close and open this again.')
        msg('confirm in your wallet: it shows ' + ethTxt(q.wei) + ' ETH to the Pons ' + (q.tx.to ? 'contract' : 'router') + '.')
        const h = await E.request({ method: 'eth_sendTransaction', params: [{ from: acct, to: q.tx.to, value: '0x' + q.wei.toString(16), data: q.tx.data }] })
        msg(`sent, waiting for the block… <a href="${EXP}/tx/${h}" target="_blank" rel="noopener">view</a>`)
        const r = await waitReceipt(h)
        if (!r) throw new Error('Still pending. Check it on the explorer in a minute: ' + h)
        if (r.status !== '0x1') throw new Error('The buy failed on chain: the price moved past your slippage. Only gas was spent. Pick ' + (slip < 15 ? (slip + 5) + '% slippage' : 'a smaller amount') + ' and try again.')
        msg(`✓ Bought about ${fmt(q.tokens)} $${o.symbol}. <a href="${EXP}/tx/${h}" target="_blank" rel="noopener">View transaction</a>`, 'ok')
        refreshBal().catch(() => {})
        const add = document.createElement('button'); add.className = 'ghost'; add.textContent = `Add $${o.symbol} to wallet`
        add.onclick = async () => { try { const ok = await E.request({ method: 'wallet_watchAsset', params: { type: 'ERC20', options: { address: o.ca, symbol: o.symbol, decimals: 18, image: o.image } } }); add.textContent = ok ? 'Added to wallet ✓' : 'Not added' } catch { add.textContent = 'The wallet declined' } }
        go.after(add); state = 'done'; go.disabled = false; go.textContent = 'Done'
      } catch (e) { msg((e && (e.message || e)) + '', 'err'); go.disabled = false }
    }
  }
})()
