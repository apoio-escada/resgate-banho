/* Abertura 1.1.1 (27/12/2026) – ao entrar em um app: ícone e nome do app, "Mais Pichilau" embaixo e o nome do desenvolvedor.
   O app carrega por trás; toque pula. Uma vez por abertura (não repete ao trocar de tela nem dentro das janelas do Banho e do Parciais).
   No Parciais ela espera os dados (ABERTURA.segura / ABERTURA.solta). No Banho só no painel do caixa (#caixa), nunca no totem.
   Tempo: o mesmo ajuste do Parciais (Ajustes > Duração da abertura; 0 = desligado), no máximo 2,4 s aqui. */
(function () {
  if (window.self !== window.top || window.ABERTURA) return;
  const A = [['parciais-venda/recolha/relatorios', '📈', 'Relatórios Pró-Frotas', ''], ['parciais-venda/recolha', '📑', 'Recolha NF-e', ''], ['parciais-venda', '📊', 'Parciais de Venda', ''], ['comanda', '🧾', 'Comanda', 'Eletrônica'], ['troca-oleo', '🛢️', 'Troca de Óleo', ''], ['encerrante-arla', '💧', 'Encerrante ARLA', ''], ['fechamento-caixa/pdv', '🧮', 'PDV Fechamento', ''], ['fechamento-caixa', '💰', 'Conferência de Caixas', ''], ['resgate-banho', '🚿', 'Resgate Banho', '']];
  const p = location.pathname; if (/\/parciais-venda\/chat/.test(p)) return;   // o chat abre direto (José, 27/12)
  let a = A.find(x => p.indexOf('/' + x[0]) >= 0);
  // app novo: entra sozinho, com o título da página e o ícone do próprio app (ou window.APP_NOME e window.APP_ICONE, um emoji)
  if (!a) {
    const pasta = p.split('/').filter(Boolean)[0], limpa = t => String(t || '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
    const nome = limpa(window.APP_NOME || document.title.split(/\s+[–—|·-]\s+/)[0].trim()), li = document.querySelector('link[rel~="icon"]');
    if (pasta && nome) a = [pasta, window.APP_ICONE ? limpa(window.APP_ICONE) : li ? `<img src="${limpa(li.href)}" alt="" style="height:1em;width:1em;object-fit:contain">` : '⛽', nome, ''];
  }
  if (!a || (a[0] === 'resgate-banho' && location.hash.indexOf('#caixa') !== 0)) return;
  const tempo = () => { let s = 5; try { const v = localStorage.getItem('parc-introSeg'); if (v !== null && v !== '') s = parseFloat(String(v).replace(/"/g, '')); } catch (e) { } return isFinite(s) ? s : 5; };
  let d = null, t0 = 0, T = 0, preso = false, iv = 0, tm = 0, teto = 0;
  function mostra(seg, segurar) {
    if (d) { if (segurar) preso = true; return; }
  const calmo = matchMedia('(prefers-reduced-motion:reduce)').matches, TT = calmo ? 900 : Math.min(2400, Math.max(1200, seg * 800));
  T = TT; t0 = performance.now(); preso = !!segurar; d = document.createElement('div'); d.id = 'abertura'; d.setAttribute('aria-hidden', 'true');
  d.innerHTML = `<style>
#abertura{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;background:radial-gradient(ellipse at 0 0,rgba(19,80,155,.22),transparent 55%),radial-gradient(ellipse at 100% 100%,rgba(233,131,0,.26),transparent 55%),#fff;overflow:hidden;cursor:pointer;transition:opacity .35s ease,visibility 0s .35s;font-family:Arial,sans-serif;-webkit-user-select:none;user-select:none}
#abertura.sai{opacity:0;visibility:hidden;pointer-events:none}
#abertura::before,#abertura::after{content:'';position:absolute;width:140vmax;height:9vmax;left:-20vmax;transform:rotate(-14deg);opacity:.12}#abertura::before{top:10%;background:#13509B}#abertura::after{bottom:10%;background:#E98300}
#abertura .ab-ic{font-size:clamp(84px,19vmin,170px);line-height:1.05;filter:drop-shadow(0 8px 14px rgba(0,0,0,.22));animation:abIc .7s cubic-bezier(.2,1.4,.4,1) both}
#abertura .ab-nome{font:900 clamp(34px,8.4vmin,84px)/1.05 Arial,sans-serif;color:#13294b;letter-spacing:-.02em;text-align:center;padding:0 5vw;margin-top:.12em;animation:abSobe .55s .18s cubic-bezier(.2,.75,.25,1) both}
#abertura .ab-mp{display:flex;align-items:flex-end;justify-content:center;transform:skewX(-8deg);margin-top:clamp(26px,6vmin,56px);animation:abMp .6s .5s cubic-bezier(.2,.75,.25,1) both}
#abertura .ab-mais{width:clamp(62px,12.5vmin,118px);height:auto;margin-right:-.1em;filter:drop-shadow(0 3px 5px rgba(0,0,0,.2))}
#abertura .ab-mp b{font:italic 900 clamp(38px,8vmin,76px)/.95 Arial,sans-serif;color:#13509B;letter-spacing:-.02em}
#abertura .ab-dev{font:italic 400 clamp(13px,2.5vmin,19px)/1.4 Arial,sans-serif;color:#44546a;margin-top:clamp(14px,3vmin,26px);text-align:center;animation:abSobe .5s .85s ease both}
#abertura .ab-l{width:min(230px,46vw);height:4px;border-radius:9px;background:rgba(19,80,155,.16);margin-top:16px;overflow:hidden}#abertura .ab-l i{display:block;height:100%;width:100%;background:linear-gradient(90deg,#13509B,#E98300);border-radius:9px;transform-origin:0 50%;animation:abL ${TT}ms linear both${segurar ? ',abP 1s ease-in-out ' + TT + 'ms infinite alternate' : ''}}
@keyframes abIc{0%{opacity:0;transform:scale(.3) rotate(-14deg)}100%{opacity:1;transform:none}}@keyframes abSobe{0%{opacity:0;transform:translateY(22px)}100%{opacity:1;transform:none}}@keyframes abMp{0%{opacity:0;transform:translateX(-46vw) skewX(-24deg)}100%{opacity:1;transform:skewX(-8deg)}}@keyframes abP{from{opacity:1}to{opacity:.35}}@keyframes abL{0%{transform:scaleX(0)}100%{transform:scaleX(1)}}
@media (prefers-reduced-motion:reduce){#abertura *{animation:none!important}}@media print{#abertura{display:none}}
</style><div class="ab-ic">${a[1]}</div><div class="ab-nome">${a[2]}${a[3] ? ' ' + a[3] : ''}</div><div class="ab-mp"><svg class="ab-mais" aria-label="Mais" viewBox="0 0 130 100"><defs><linearGradient id="abG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFC04D"/><stop offset=".55" stop-color="#F08A00"/><stop offset="1" stop-color="#D45F00"/></linearGradient><mask id="abM" maskUnits="userSpaceOnUse" x="-20" y="0" width="200" height="100"><rect x="-20" y="6.0" width="200" height="8" rx="4" fill="#fff"/><rect x="-20" y="17.0" width="200" height="8" rx="4" fill="#fff"/><rect x="-20" y="28.0" width="200" height="8" rx="4" fill="#fff"/><rect x="-20" y="39.0" width="200" height="8" rx="4" fill="#fff"/><rect x="-20" y="50.0" width="200" height="8" rx="4" fill="#fff"/><rect x="-20" y="61.0" width="200" height="8" rx="4" fill="#fff"/><rect x="-20" y="72.0" width="200" height="8" rx="4" fill="#fff"/><rect x="-20" y="83.0" width="200" height="8" rx="4" fill="#fff"/></mask></defs><g transform="skewX(-14) translate(14,0)"><path d="M6 33h18M0 50h24M10 67h14" stroke="#13509B" stroke-width="6" stroke-linecap="round"/><path mask="url(#abM)" d="M66 15A9 9 0 0 1 75 6H82L88 12V39H113A9 9 0 0 1 122 48V55L116 61H88V85A9 9 0 0 1 79 94H72L66 88V61H41A9 9 0 0 1 32 52V45L38 39H66Z" fill="url(#abG)"/></g></svg><b>Pichilau</b></div><div class="ab-dev">Desenvolvido por J.Magno<span></span></div><div class="ab-l"><i></i></div>`;
  (document.body || document.documentElement).appendChild(d);
  // versão e data, quando o app já tiver carregado
  const ver = () => { let v = window.APP_VERSAO || ''; for (const n of ['VERSAO_APP', 'VERSAO_RECOLHA_APP', 'VERSAO_CHAT', 'VERSAO']) { if (v) break; try { v = (0, eval)(`typeof ${n}==='undefined'?'':${n}`); } catch (e) { } } if (!v) { const t = /Vers[ãa]o ([\d.]+)/.exec((document.getElementById('sobre') || {}).textContent || ''); if (t) v = t[1]; } return String(v || '').replace(/^v/i, ''); };
  iv = setInterval(() => { const v = ver(); if (v) { clearInterval(iv); d.querySelector('.ab-dev span').textContent = ' · v' + v + (window.APP_DATA ? ' · ' + window.APP_DATA : ''); } }, 80);
  d.onclick = fim; tm = setTimeout(() => { if (!preso) fim(); }, T); teto = setTimeout(fim, 30000);
  }
  function fim() { if (!d) return; const x = d; d = null; clearInterval(iv); clearTimeout(tm); clearTimeout(teto); x.classList.add('sai'); setTimeout(() => x.remove(), 450); }
  window.ABERTURA = {
    segura() { if (tempo() > 0) mostra(tempo(), true); },
    /** Dados prontos: sai, respeitando o tempo mínimo da animação. */
    solta() { return new Promise(ok => { if (!d) return ok(); preso = false; setTimeout(() => { fim(); setTimeout(ok, 200); }, Math.max(0, T - (performance.now() - t0))); }); },
    ver(seg) { fim(); setTimeout(() => mostra(seg || 5), 500); }
  };
  try { if (sessionStorage.getItem('abertura_' + a[0])) return; sessionStorage.setItem('abertura_' + a[0], '1'); } catch (e) { }
  if (tempo() > 0) mostra(tempo());
})();
