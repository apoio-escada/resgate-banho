/* Cores 1.0.2 (26/12/2026) – a pessoa escolhe a cor do app na bolinha do canto; e a linha "Desenvolvido por J.Magno · versão · atualização" abaixo do nome do app.
 * Nos apps do login único quem carrega é o login-unico.js. O Banho tem a própria cópia (independente).
 * PCORES.inicia({ quem(): código de quem está usando ou '', carrega(): {on, cor:{h,s}|null, visto}, grava({cor, visto}) })
 * Troca só os tons azul e roxo da marca, mantendo o contraste. Verde, vermelho e laranja (certo, errado, atenção) não mudam. */
(function () {
  if (window.PCORES) return;
  const dentro = (() => { try { return window.top !== window.self; } catch (e) { return true; } })();
  const pai = () => { try { return dentro && window.parent.PCORES || null; } catch (e) { return null; } };
  /* ---------- contas de cor ---------- */
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const hsl = c => { const [r, g, b] = c.map(v => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2; let h = 0; if (d) h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; };
  const rgb = (h, s, l) => { const f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };
  const comLum = (h, s, alvo) => { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (lum(rgb(h, s, m)) < alvo) a = m; else b = m; } return rgb(h, s, (a + b) / 2); };
  function troca(c, cor) {
    const [h, s] = hsl(c), L = lum(c); if (h < 195 || h > 300 || L < 0.02) return null; if (s < (L > 0.75 ? 0.2 : 0.4)) return null;
    return comLum(cor.h, L > 0.75 ? Math.min(s, 0.9) * (0.35 + 0.65 * cor.s) : cor.s, L <= 0.18 ? Math.min(0.175, L * 1.7) : L);   // até 0,175: letra branca em cima continua legível
  }
  const RE = /#([0-9a-f]{6})\b|#([0-9a-f]{3})\b|rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)([^)]*)\)/gi;
  const pinta = (txt, cor) => txt.replace(RE, (t, a, b, r, g, bl, resto) => { const c = a ? [0, 2, 4].map(i => parseInt(a.substr(i, 2), 16)) : b ? [...b].map(x => parseInt(x + x, 16)) : [+r, +g, +bl], n = troca(c, cor); if (!n) return t; return r != null && resto ? `rgba(${n.join(', ')}${resto})` : `rgb(${n.join(', ')})`; });
  /* ---------- aplica nas folhas de estilo da página ---------- */
  const ORIG = new Map(); let ATUAL = null, nF = 0, meta0 = null;
  function regras(l, f) { for (const r of l || []) { if (r.style && r.style.cssText && !r.parentRule?.name) f(r); if (r.cssRules && r.cssRules.length) try { regras(r.cssRules, f); } catch (e) { } } }
  function aplica(cor) {
    ATUAL = cor && cor.h != null ? { h: +cor.h, s: +cor.s } : null; if (!ATUAL && !ORIG.size) { filhos(); return; }
    for (const f of document.styleSheets) { if (f.ownerNode && f.ownerNode.id === 'pc-css') continue; let l; try { l = f.cssRules; } catch (e) { continue; }
      regras(l, r => { let o = ORIG.get(r); if (o === undefined) { const t = r.style.cssText; RE.lastIndex = 0; o = RE.test(t) ? t : null; RE.lastIndex = 0; ORIG.set(r, o); } if (o === null) return; const n = ATUAL ? pinta(o, ATUAL) : o; if (r.style.cssText !== n) r.style.cssText = n; }); }
    raiz(); nF = document.styleSheets.length; const m = document.querySelector('meta[name=theme-color]'); if (m) { if (meta0 === null) meta0 = m.content; m.content = ATUAL ? pinta(meta0, ATUAL) : meta0; } filhos();
  }
  /* cor que o app põe direto na página (ex.: a cor do posto no Troca de Óleo) */
  const RZ = {}; function raiz() { const r = document.documentElement.style; for (const k of [...r]) { if (k.indexOf('--') || k.indexOf('--pc') === 0) continue; const v = r.getPropertyValue(k).trim(); if (!RZ[k] || RZ[k].n !== v) RZ[k] = { o: v, n: v }; const n = ATUAL ? pinta(RZ[k].o, ATUAL) : RZ[k].o; if (n !== v) r.setProperty(k, n); RZ[k].n = n; } }
  function filhos() { document.querySelectorAll('iframe').forEach(i => { try { if (i.contentWindow.PCORES) i.contentWindow.PCORES.aplica(ATUAL); } catch (e) { } }); }
  /* ---------- linha do crédito, versão e data ---------- */
  function versao() { let v = window.APP_VERSAO || ''; if (!v) for (const n of ['VERSAO_APP', 'VERSAO_RECOLHA_APP', 'VERSAO_CHAT', 'VERSAO_SITE', 'VERSAO']) { try { v = (0, eval)(`typeof ${n}==='undefined'?'':${n}`); } catch (e) { } if (v) break; } if (!v) { const t = /Vers[ãa]o ([\d.]+)/.exec((document.getElementById('sobre') || {}).textContent || ''), s = [...document.scripts].map(x => /\/(?:app|index)\.js\?v=([\w.-]+)/.exec(x.src)).find(Boolean); if (t || s) v = (t || s)[1]; } return String(v || ''); }
  let DATA = null; const ondeNome = () => [...document.querySelectorAll('#ttl, header h1, .topo h1, header .marca .txt')].find(e => e.offsetParent !== null && !e.closest('dialog'));
  async function credito() {
    if (dentro || window.LU_SEM_CREDITO) return; const e = ondeNome(); if (!e || e.querySelector('.pc-cred')) return;
    if (!DATA) DATA = fetch(location.pathname, { method: 'HEAD', cache: 'no-cache' }).then(r => { const d = r.headers.get('last-modified'); return d ? new Date(d).toLocaleDateString('pt-BR') : ''; }).catch(() => ''); const data = await DATA; if (e.querySelector('.pc-cred') || !e.isConnected) return;
    const i = document.createElement('i'), v = versao(); i.className = 'pc-cred'; i.textContent = 'Desenvolvido por J.Magno' + (v ? ' · v' + v.replace(/^v/i, '') : '') + (data ? ' · ' + data : ''); i.title = 'Versão e data da última atualização'; e.appendChild(i);
  }
  /* ---------- bolinha e leque ---------- */
  let CFG = null, QUEM = '', EST = null, bola = null, leque = null, segura = false, vindo = '';
  const PRONTAS = [['Rosa', 335, .85], ['Vermelho', 2, .75], ['Laranja', 24, .9], ['Verde', 145, .7], ['Turquesa', 180, .8], ['Azul', 212, .8], ['Roxo', 275, .65], ['Grafite', 215, .12]];
  function css() { if (document.getElementById('pc-css')) return; const s = document.createElement('style'); s.id = 'pc-css'; s.textContent = `
.pc-cred{display:block;font:italic 400 11px/1.25 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;letter-spacing:0;text-transform:none;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.pc-bola{position:fixed;left:calc(8px + env(safe-area-inset-left,0px));bottom:10px;width:34px;height:34px;border-radius:50%;border:3px solid #fff;padding:0;box-shadow:0 2px 8px rgba(0,0,0,.4);cursor:pointer;z-index:15;background:conic-gradient(#f33,#fa0,#fe3,#3c5,#1cc,#36f,#a3e,#f39,#f33);touch-action:none}
.pc-bola::after{content:"";position:absolute;inset:-7px;border-radius:50%}
.pc-lq{position:fixed;left:calc(8px + env(safe-area-inset-left,0px));z-index:61;background:#fff;color:#222;border-radius:16px;box-shadow:0 8px 34px rgba(0,0,0,.35);padding:14px;width:252px;font:14px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.pc-lq b{font-size:16px;display:block;margin-bottom:2px}.pc-lq p{margin:0 0 10px;color:#555}
.pc-roda{position:relative;width:190px;height:190px;margin:0 auto 12px;border-radius:50%;touch-action:none;cursor:crosshair;background:radial-gradient(closest-side,#8a8a8a 0,rgba(138,138,138,0) 78%),conic-gradient(from 90deg,hsl(0 85% 55%),hsl(45 85% 55%),hsl(90 85% 50%),hsl(135 85% 45%),hsl(180 85% 45%),hsl(225 85% 58%),hsl(270 85% 58%),hsl(315 85% 58%),hsl(360 85% 55%))}
.pc-roda i{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.6);pointer-events:none}
.pc-pr{display:flex;justify-content:space-between;margin-bottom:12px}.pc-pr button{width:25px;height:25px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #999;padding:0;cursor:pointer}
.pc-lq .pc-ac{display:flex;gap:8px}.pc-lq .pc-ac button{flex:1;min-height:42px;border-radius:9px;border:1px solid #bbb;background:#fff;color:#222;font:600 14px system-ui,sans-serif;cursor:pointer}.pc-lq .pc-ac .p{background:#222;color:#fff;border-color:#222}
.pc-anel{animation:pcA 1.2s ease-in-out 6}@keyframes pcA{50%{box-shadow:0 0 0 10px rgba(255,180,0,.45),0 2px 8px rgba(0,0,0,.4)}}
@media (prefers-reduced-motion:reduce){.pc-anel{animation:none;outline:3px solid #fa0}}@media print{.pc-bola,.pc-lq{display:none!important}}`; document.head.appendChild(s); }
  const local = v => { const k = 'pich_cor_' + QUEM; try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } return null; };
  /* fica acima da barra de baixo do app, se houver */
  function lugar() { if (!bola || bola.hidden) return; bola.style.visibility = !leque && tapado() ? 'hidden' : ''; let b = 10; for (let i = 0; i < 4; i++) { const y = innerHeight - b - 17, e = document.elementsFromPoint(25, y).find(x => x !== bola && !x.closest('.pc-lq,.pc-bola')); let p = e; const bt = e && document.documentElement.scrollHeight <= innerHeight + 2 && e.closest('button,a,input,select'); if (bt) p = bt; else while (p && p !== document.body && !/fixed|sticky/.test(getComputedStyle(p).position)) p = p.parentElement; if (!p || p === document.body || p === document.documentElement || p.offsetHeight > 150 || (p !== bt && p.offsetWidth < innerWidth * 0.5) || b > innerHeight * 0.4 || getComputedStyle(p).pointerEvents === 'none') break; b = innerHeight - p.getBoundingClientRect().top + 8; } bola.style.bottom = b + 'px'; if (leque) leque.style.bottom = Math.max(8, Math.min(b + 44, innerHeight - leque.offsetHeight - 8)) + 'px'; }
  function fecha(salvar) { if (!leque) return; leque.remove(); leque = null; if (salvar && EST) { local({ cor: ATUAL, visto: true }); EST.cor = ATUAL; EST.visto = true; Promise.resolve(CFG.grava({ cor: ATUAL, visto: true })).catch(() => { }); } }
  function novaJanela(html) { if (leque) leque.remove(); leque = document.createElement('div'); leque.className = 'pc-lq'; leque.setAttribute('role', 'dialog'); leque.setAttribute('aria-label', 'Cor do app'); leque.innerHTML = html; document.body.appendChild(leque); lugar(); }
  function abre() {
    novaJanela(`<b>Cor do meu app</b><p>Arraste a bolinha até a cor que você quer.</p><div class="pc-roda"><i></i></div><div class="pc-pr">${PRONTAS.map(([n, h, s], i) => `<button type="button" data-i="${i}" title="${n}" aria-label="${n}" style="background:hsl(${h} ${s * 100}% 45%)"></button>`).join('')}</div><div class="pc-ac"><button type="button" class="o">Cor original</button><button type="button" class="p">Pronto</button></div>`);
    const roda = leque.querySelector('.pc-roda'); marca(); roda.onpointerdown = e => { segura = true; e.preventDefault(); move(e); };
    leque.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const p = PRONTAS[+b.dataset.i]; aplica({ h: p[1], s: p[2] }); marca(); }); leque.querySelector('.o').onclick = () => { aplica(null); marca(); }; leque.querySelector('.p').onclick = () => fecha(true);
  }
  function marca() { const i = leque && leque.querySelector('.pc-roda i'); if (!i) return; const c = ATUAL || { h: 212, s: .8 }, a = c.h * Math.PI / 180, r = Math.max(0, Math.min(1, (c.s - .1) / .8)) * 82; i.style.left = 95 + Math.cos(a) * r + 'px'; i.style.top = 95 + Math.sin(a) * r + 'px'; i.style.background = ATUAL ? `hsl(${c.h} ${c.s * 100}% 45%)` : '#13509B'; }
  let quadro = 0; function move(e) { const roda = leque && leque.querySelector('.pc-roda'); if (!segura || !roda) return; const q = roda.getBoundingClientRect(), x = e.clientX - q.left - 95, y = e.clientY - q.top - 95, d = Math.hypot(x, y); if (vindo && d > 95) return; vindo = ''; const cor = { h: Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360), s: Math.round((.1 + .8 * Math.min(1, d / 82)) * 100) / 100 }; cancelAnimationFrame(quadro); quadro = requestAnimationFrame(() => { aplica(cor); marca(); }); }
  addEventListener('pointermove', move); addEventListener('pointerup', () => { segura = false; vindo = ''; }); addEventListener('pointercancel', () => { segura = false; vindo = ''; });
  addEventListener('keydown', e => { if (e.key === 'Escape') fecha(true); });
  document.addEventListener('pointerdown', e => { if (leque && leque.querySelector('.pc-roda') && !e.target.closest('.pc-lq,.pc-bola')) fecha(true); }, true);
  /* tem janela do app na frente? (as que não usam <dialog>) */
  function tapado() { let p = document.elementFromPoint(innerWidth / 2, innerHeight / 2); while (p && p !== document.body && p !== document.documentElement) { if (getComputedStyle(p).position === 'fixed' && p.offsetWidth > innerWidth * 0.8 && p.offsetHeight > innerHeight * 0.7) return true; p = p.parentElement; } return false; }
  function novidade() {
    if (self !== top || tapado() || !EST || !EST.on || EST.visto || leque || document.querySelector('dialog[open],.lu-fundo') || !bola || bola.hidden) return;
    novaJanela('<b>✨ Novidade: a sua cor!</b><p>Agora você escolhe a cor do app. Toque na bolinha colorida aqui embaixo e arraste até a cor que gostar. Vale só para você.</p><div class="pc-ac"><button type="button" class="o">Depois</button><button type="button" class="p">Escolher cor</button></div>'); bola.classList.add('pc-anel');
    const viu = () => { EST.visto = true; local({ cor: ATUAL, visto: true }); bola.classList.remove('pc-anel'); Promise.resolve(CFG.grava({ visto: true })).catch(() => { }); };
    leque.querySelector('.o').onclick = () => { viu(); fecha(); }; leque.querySelector('.p').onclick = () => { viu(); abre(); };
  }
  function mostraBola() {
    const on = !!(QUEM && EST && EST.on); if (on && !bola) { css(); bola = document.createElement('button'); bola.type = 'button'; bola.className = 'pc-bola'; bola.title = 'Cor do meu app'; bola.setAttribute('aria-label', 'Escolher a cor do app');
      bola.onpointerdown = e => { e.preventDefault(); try { bola.releasePointerCapture(e.pointerId); } catch (x) { } if (leque && leque.querySelector('.pc-roda')) { fecha(true); return; } if (EST && !EST.visto) { EST.visto = true; bola.classList.remove('pc-anel'); } abre(); segura = true; vindo = 'bola'; }; bola.onclick = e => { if (!e.detail && !leque) abre(); }; document.body.appendChild(bola); }
    if (bola) bola.hidden = !on; if (!on) fecha(); else lugar();
  }
  async function entra(q) {
    QUEM = q; EST = null; fecha(); if (!q) { aplica(null); mostraBola(); return; }
    const l = local(); if (l && l.cor && !l.off) aplica(l.cor); let e = null; try { e = await CFG.carrega(); } catch (x) { } if (QUEM !== q) return;
    EST = e ? { on: e.on !== false, cor: e.cor || null, visto: !!e.visto } : { on: !(l && l.off), cor: l && l.cor || null, visto: true }; if (e) local({ cor: EST.cor, visto: EST.visto, off: !EST.on || undefined });
    aplica(EST.on ? EST.cor : null); mostraBola(); setTimeout(novidade, 1800);
  }
  function ronda() { credito(); if (dentro) return; if (ATUAL) { if (document.styleSheets.length !== nF) aplica(ATUAL); else raiz(); } if (!CFG) return; const q = String(CFG.quem() || ''); if (q !== QUEM) entra(q); else { lugar(); if (EST && !EST.visto && !leque) novidade(); } }
  window.PCORES = { versao: '1.0.2', aplica, atual: () => ATUAL, estado: () => EST, recarrega: () => { const q = QUEM; QUEM = ''; if (q) entra(q); }, inicia(c) { if (CFG) return; CFG = c; if (!dentro) ronda(); } };
  function comeca() { css(); const p = pai(); if (p) aplica(p.atual()); ronda(); setInterval(ronda, 1500); addEventListener('resize', lugar); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', comeca); else comeca();
})();
