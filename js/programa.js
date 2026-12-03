/* Web Docente · Programa y evaluación por contenido y PDA (integra el control «Evaluación trimestral» de La Tiza Digital):
   catálogo de contenidos, PDA e indicadores de 1° a 6°, actividades ligadas a su PDA, promedio por PDA y por contenido,
   participación con rúbrica de 10 criterios, niveles de logro y alumnos en riesgo. */
(function (WD) {
  'use strict';
  const { esc } = WD;

  /* ---------- niveles de logro ---------- */
  WD.NIVELES = [{ min: 9, t: 'Sobresaliente', cls: 'ok' }, { min: 8, t: 'Satisfactorio', cls: 'ok' }, { min: 6, t: 'En proceso', cls: 'warn' }, { min: 0, t: 'Requiere apoyo', cls: 'bad' }];
  WD.nivelDe = (n) => (n === null || n === undefined || n === '' ? null : WD.NIVELES.find((x) => Number(n) >= x.min));
  WD.pillNivel = (n, corto) => { const v = WD.nivelDe(n); return v ? `<span class="pill ${v.cls}" style="white-space:nowrap">${corto ? v.t.split(' ')[0] : v.t}</span>` : ''; };

  /* ---------- catálogo por grado (se carga solo cuando se necesita) ---------- */
  WD.gradoNum = () => { const m = String(WD.state.escuela.grado || '').match(/[1-6]/); return m ? Number(m[0]) : null; };
  const cargando = {};
  WD.cargarPDA = (g = WD.gradoNum()) => {
    if (!g) return Promise.resolve(null);
    if (WD.PDA_CAT && WD.PDA_CAT[g]) return Promise.resolve(WD.PDA_CAT[g]);
    if (!cargando[g]) cargando[g] = new Promise((res) => { const s = document.createElement('script'); s.src = `js/pda/pda-${g}.js?v=${WD.VERSION}`; s.onload = () => res(WD.PDA_CAT[g]); s.onerror = () => { delete cargando[g]; res(null); }; document.head.appendChild(s); });
    return cargando[g];
  };
  // Devuelve el catálogo si ya está; si no, lo pide y vuelve a dibujar al llegar
  WD.catPDA = () => { const g = WD.gradoNum(); if (!g) return null; if (WD.PDA_CAT && WD.PDA_CAT[g]) return WD.PDA_CAT[g]; WD.cargarPDA(g).then((c) => { if (c) { WD.vincularPDA(); WD.refrescar(); } }); return undefined; };
  const contenidos = (campo) => { const c = WD.catPDA(); return (c && c[campo]) || []; };
  WD.pdaDe = (act) => { if (!act || !act.pda) return null; const cs = contenidos(act.campo); const c = cs[act.pda.c]; const p = c && c.p[act.pda.p]; return p ? { contenido: c.c, pda: p.t, indicadores: p.i, ci: act.pda.c, pi: act.pda.p } : null; };

  /* ---------- ligar las actividades de la planeación con su PDA (sin IA: por palabras en común) ---------- */
  const VACIAS = new Set('de la el los las y en con para por del al un una sus su que se a o e lo le como sobre entre desde sus mas más'.split(' '));
  const palabras = (t) => new Set(WD.norm(t || '').replace(/[^a-zñ0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !VACIAS.has(w)));
  const parecido = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; a.forEach((w) => { if (b.has(w)) n++; }); return n / Math.min(a.size, b.size); };
  WD.buscarPDA = (campo, textoCont, textosPda) => {
    const cs = contenidos(campo); if (!cs.length) return null;
    const tc = palabras(textoCont); const tps = (textosPda || []).map((t) => palabras(String(t).replace(/^P\d+\s*[:.]\s*/, '')));
    let mejor = null, ms = 0;
    cs.forEach((c, ci) => { const sc = parecido(tc, palabras(c.c)); c.p.forEach((p, pi) => { const tp = palabras(p.t + ' ' + p.i.join(' ')); const sp = tps.length ? Math.max(...tps.map((x) => parecido(x, tp))) : 0; const s = sp * 0.75 + sc * 0.25 + (sc > 0.6 ? 0.05 : 0); if (s > ms) { ms = s; mejor = { c: ci, p: pi }; } }); });
    return ms >= 0.45 ? mejor : null;
  };
  WD.vincularPDA = () => {
    if (!WD.catPDA()) return 0; let n = 0;
    const ses = new Map(WD.state.planeaciones.flatMap((p) => p.sesiones).map((s) => [s.id, s]));
    WD.state.actividades.forEach((a) => {
      if (a.pda || a.pdaNo) return; const s = a.sesionId && ses.get(a.sesionId); if (!s) return;
      const m = WD.buscarPDA(a.campo, s.contenido, s.pdaTexto && s.pdaTexto.length ? s.pdaTexto : [s.pda]); if (m) { a.pda = m; a.pdaAuto = true; n++; }
    });
    if (n) WD.save(); return n;
  };
  // Selector en la actividad
  WD.selectorPDAHTML = (act) => {
    const cat = WD.catPDA(); if (!WD.gradoNum()) return '<p class="tiny muted" style="margin:0">Escribe el grado en Escuela para ver los contenidos y PDA de tu grado.</p>';
    if (!cat) return '<p class="tiny muted" style="margin:0">Cargando contenidos y PDA…</p>';
    const cs = contenidos(act.campo); const ci = act.pda ? act.pda.c : -1; const c = cs[ci];
    return `<div class="stack" style="gap:6px"><div class="row"><b class="small" style="flex:1">Contenido y PDA del programa</b>${act.pdaAuto ? '<span class="pill">elegido solo</span>' : ''}</div>
      <select class="in" data-pda-c="${act.id}"><option value="">— Sin contenido —</option>${cs.map((x, i) => `<option value="${i}" ${i === ci ? 'selected' : ''}>${i + 1}. ${esc(x.c)}</option>`).join('')}</select>
      ${c ? `<select class="in" data-pda-p="${act.id}"><option value="">— Elige el PDA —</option>${c.p.map((p, i) => `<option value="${i}" ${act.pda && act.pda.p === i ? 'selected' : ''}>PDA ${i + 1}. ${esc(p.t)}</option>`).join('')}</select>` : ''}
      ${act.pda && c && c.p[act.pda.p] ? `<details><summary class="tiny muted" style="cursor:pointer">Indicadores de este PDA</summary><ul class="small" style="margin:6px 0 0;padding-left:18px">${c.p[act.pda.p].i.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}</div>`;
  };
  document.addEventListener('change', (e) => {
    const t = e.target; const id = t.dataset && (t.dataset.pdaC || t.dataset.pdaP); if (!id) return;
    const act = WD.state.actividades.find((a) => a.id === id); if (!act) return;
    if (t.dataset.pdaC !== undefined) { if (t.value === '') { act.pda = null; act.pdaNo = true; } else { act.pda = { c: Number(t.value), p: 0 }; act.pdaNo = false; } }
    else if (t.value !== '' && act.pda) act.pda.p = Number(t.value);
    act.pdaAuto = false; WD.save(); WD.abrirActividad(act.id);
  });

  /* ---------- promedios por PDA y por contenido ---------- */
  const prom = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? WD.round1(v.reduce((t, x) => t + x, 0) / v.length) : null; };
  WD.notaPDA = (alId, tri, campo, ci, pi) => prom(WD.state.actividades.filter((a) => a.trimestre === tri && a.campo === campo && a.pda && a.pda.c === ci && (pi === undefined || a.pda.p === pi)).map((a) => WD.califActividad(a, alId)));
  WD.detalleContenidos = (alId, tri) => {
    const out = []; WD.CAMPOS.forEach((campo) => { const vistos = new Set(WD.state.actividades.filter((a) => a.trimestre === tri && a.campo === campo && a.pda).map((a) => a.pda.c));
      [...vistos].sort((x, y) => x - y).forEach((ci) => { const n = WD.notaPDA(alId, tri, campo, ci); const c = contenidos(campo)[ci]; if (c && n !== null) out.push({ campo, contenido: c.c, nota: n }); }); });
    return out;
  };

  /* ---------- participación: rúbrica de 10 criterios (1 punto cada uno) por trimestre ---------- */
  const CRIT_PART = ['Participa en clase', 'Trae su material', 'Trabaja en equipo', 'Respeta turnos', 'Termina actividad diaria', 'Sigue indicaciones', 'Cuida su trabajo y libreta', 'Respeta a compañeros', 'Muestra interés', 'Tareas en casa'];
  const P = () => { const s = WD.state; if (!s.participacion || typeof s.participacion !== 'object') s.participacion = {}; if (!Array.isArray(s.participacion.criterios) || !s.participacion.criterios.length) s.participacion.criterios = CRIT_PART.slice(); if (!s.participacion.marcas) s.participacion.marcas = {}; return s.participacion; };
  WD.notaParticipacion = (alId, tri) => { const r = (P().marcas[tri] || {})[alId]; if (!r) return null; const n = P().criterios.length; return n ? Math.round((100 * P().criterios.filter((_, i) => r[i]).length) / n) / 10 : null; };
  const regP = (tri, al) => { const m = (P().marcas[tri] = P().marcas[tri] || {}); return (m[al] = m[al] || P().criterios.map(() => false)); };
  WD.act.paMarca = (el) => { const r = regP(Number(el.dataset.t), el.dataset.al); const i = Number(el.dataset.i); r[i] = !r[i]; WD.save(); WD.refrescar(); };
  WD.act.paFila = (el) => { const r = regP(Number(el.dataset.t), el.dataset.al); const todo = r.every(Boolean); r.fill(!todo); WD.save(); WD.refrescar(); };
  WD.act.paCriterios = () => {
    const m = WD.modal(`<div class="row"><h2 style="flex:1">Criterios de participación</h2><button class="x" data-act="cerrarModal" aria-label="Cerrar">×</button></div>
      <p class="small muted" style="margin:0">Uno por renglón. Cada criterio que cumple suma; la nota sale sobre 10.</p>
      <textarea class="in" id="pa-crit" style="min-height:220px">${esc(P().criterios.join('\n'))}</textarea>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-act="cerrarModal">Cancelar</button><button class="btn pri" id="pa-ok">Guardar</button></div>`);
    m.querySelector('#pa-ok').onclick = () => { const nv = m.querySelector('#pa-crit').value.split('\n').map((x) => x.trim()).filter(Boolean); if (!nv.length) return; const vj = P().criterios;
      Object.values(P().marcas).forEach((t) => Object.keys(t).forEach((al) => { const r = t[al]; t[al] = nv.map((c) => { const k = vj.indexOf(c); return k >= 0 ? !!r[k] : false; }); }));
      P().criterios = nv; WD.save(); WD.cerrarModal(); WD.refrescar(); };
  };
  WD.act.usarPesosTiza = () => { const t = WD.state.trimestres.find((x) => x.n === WD.evTriActual()); WD.CAMPOS.forEach((c) => { t.pesos[c] = { ...WD.PESOS_TIZA }; }); WD.save(); WD.refrescar(); WD.toast('Listo: Trabajos 50 · Examen 40 · Participación 10 · Asistencia 0'); };

  /* ---------- pestañas de Evaluación ---------- */
  let campoPDA = null;
  WD.act.evCampoPDA = (el) => { campoPDA = el.dataset.c; WD.refrescar(); };
  WD.act.evVincular = () => { const n = WD.vincularPDA(); WD.toast(n ? `Ligué ${n} actividad${n === 1 ? '' : 'es'} con su PDA.` : 'No encontré más actividades para ligar. Puedes elegir el PDA dentro de cada actividad.', 4000); WD.refrescar(); };
  const CHK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const celda = (n) => (n === null ? '<td class="c faint">—</td>' : `<td class="c"><span class="pill ${WD.nivelDe(n).cls}">${n}</span></td>`);

  WD.evTabPDA = (tri, als) => {
    if (!WD.gradoNum()) return '<div class="empty"><h3>¿Qué grado das?</h3><p class="small">Escríbelo en Escuela y aquí aparecen todos los contenidos y PDA de tu grado.</p><a class="btn pri" href="#escuela">Ir a Escuela</a></div>';
    const cat = WD.catPDA(); if (!cat) return '<p class="muted">Cargando los contenidos y PDA de tu grado…</p>';
    WD.vincularPDA();
    const campo = campoPDA || WD.CAMPOS[0]; const cs = cat[campo] || [];
    const acts = WD.state.actividades.filter((a) => a.trimestre === tri && a.campo === campo);
    const ligadas = acts.filter((a) => a.pda); const sinPDA = acts.length - ligadas.length;
    const vistos = new Set(ligadas.map((a) => `${a.pda.c}.${a.pda.p}`)); const totPDA = cs.reduce((t, c) => t + c.p.length, 0);
    const usados = cs.map((c, ci) => ({ c, ci, ps: c.p.map((p, pi) => ({ p, pi })).filter(({ pi }) => vistos.has(`${ci}.${pi}`)) })).filter((x) => x.ps.length);
    return `<div class="row"><div class="tabs">${WD.CAMPOS.map((c) => `<button class="${c === campo ? 'on' : ''}" data-act="evCampoPDA" data-c="${esc(c)}">${WD.CAMPO_CORTO[c]}</button>`).join('')}</div><span style="flex:1"></span>${sinPDA ? `<button class="btn sm" data-act="evVincular">Ligar actividades con su PDA</button>` : ''}</div>
      <div class="card row" style="gap:16px"><div style="flex:1;min-width:200px"><b>${vistos.size} de ${totPDA}</b> PDA evaluados este trimestre en ${esc(WD.CAMPO_CORTO[campo])}<div style="height:8px;border-radius:4px;background:var(--surface-2);margin-top:6px;overflow:hidden"><i style="display:block;height:100%;width:${totPDA ? (100 * vistos.size) / totPDA : 0}%;background:var(--accent)"></i></div></div>
        <span class="small muted">${ligadas.length} actividad${ligadas.length === 1 ? '' : 'es'} con PDA${sinPDA ? ` · <b>${sinPDA}</b> sin PDA (ábrelas y elige su contenido)` : ''}</span></div>
      ${usados.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="c" rowspan="2">N°</th><th rowspan="2">Alumno</th>${usados.map((x) => `<th class="c" colspan="${x.ps.length + 1}" style="white-space:normal;min-width:120px;font-size:11px" title="${esc(x.c.c)}">${x.ci + 1}. ${esc(x.c.c.length > 60 ? x.c.c.slice(0, 58) + '…' : x.c.c)}</th>`).join('')}</tr>
          <tr>${usados.map((x) => x.ps.map(({ p, pi }) => `<th class="c" title="${esc(p.t)}" style="font-size:11px">PDA ${pi + 1}</th>`).join('') + '<th class="c" style="font-size:11px">Prom.</th>').join('')}</tr></thead>
        <tbody>${als.map((a) => `<tr><td class="c faint">${esc(a.num || '')}</td><td>${esc(WD.nombreLista(a))}</td>${usados.map((x) => x.ps.map(({ pi }) => celda(WD.notaPDA(a.id, tri, campo, x.ci, pi))).join('') + celda(WD.notaPDA(a.id, tri, campo, x.ci)).replace('<td class="c">', '<td class="c" style="background:var(--surface-2)">')).join('')}</tr>`).join('')}</tbody></table></div>
        <p class="tiny muted">Pasa el dedo o el ratón sobre «PDA 1, 2…» para leerlo completo. Sobresaliente 9-10 · Satisfactorio 8 · En proceso 6-7 · Requiere apoyo menos de 6.</p>` : `<div class="empty"><h3>Aún no hay actividades con PDA en ${esc(WD.CAMPO_CORTO[campo])}</h3><p class="small">Las actividades de tu planeación se ligan solas a su PDA. También puedes elegirlo dentro de cada actividad.</p></div>`}
      <details class="card"><summary style="cursor:pointer"><b>Todos los contenidos y PDA de ${esc(WD.CAMPO_CORTO[campo])} · ${WD.gradoNum()}°</b></summary>
        <div class="stack" style="margin-top:10px">${cs.map((c, ci) => `<div><b class="small">${ci + 1}. ${esc(c.c)}</b><ul class="small" style="margin:4px 0 0;padding-left:18px">${c.p.map((p, pi) => `<li>${vistos.has(`${ci}.${pi}`) ? '✓ ' : ''}${esc(p.t)}</li>`).join('')}</ul></div>`).join('')}</div></details>`;
  };

  WD.evTabParticipacion = (tri, als) => {
    const cr = P().criterios; const T = WD.state.trimestres.find((x) => x.n === tri); const w = T ? Number(T.pesos[WD.CAMPOS[0]].participacion) || 0 : 0;
    return `<div class="row"><p class="small muted" style="flex:1;margin:0">Palomita a cada criterio que cumple en el trimestre ${tri}. La nota sale sobre 10 y vale <b>${w}%</b> en cada campo${w ? '' : ' (dale valor en «Valores del trimestre»)'}.</p><button class="btn sm" data-act="paCriterios">Criterios</button></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th class="c">N°</th><th>Alumno</th>${cr.map((c) => `<th class="c" style="white-space:normal;min-width:64px;max-width:90px;font-size:11px;line-height:1.2">${esc(c)}</th>`).join('')}<th class="c">Nota</th></tr></thead>
      <tbody>${als.map((a) => { const r = (P().marcas[tri] || {})[a.id]; const n = WD.notaParticipacion(a.id, tri);
        return `<tr><td class="c faint">${esc(a.num || '')}</td><td><button class="link" data-act="paFila" data-t="${tri}" data-al="${a.id}" title="Palomita a todo / quitar todo">${esc(WD.nombreLista(a))}</button></td>${cr.map((c, i) => { const on = r && r[i]; return `<td class="c"><button class="ckb ${on ? 'on' : ''}" title="${esc(c)}" aria-label="${esc(WD.nombreLista(a))}: ${esc(c)}" aria-pressed="${on ? 'true' : 'false'}" data-act="paMarca" data-t="${tri}" data-al="${a.id}" data-i="${i}"><span class="ckb-c">${on ? CHK : ''}</span></button></td>`; }).join('')}${celda(n)}</tr>`; }).join('')}</tbody></table></div>
      <p class="tiny muted">Toca el nombre para palomear o quitar todo.</p>`;
  };

  let limNota = 6, limFaltas = 5;
  WD.act.riesgoLim = (el) => { if (el.dataset.k === 'n') limNota = Number(el.value) || 6; else limFaltas = Number(el.value) || 5; WD.refrescar(); };
  WD.alumnosEnRiesgo = (tri) => { const r = WD.rangoTri(tri);
    return WD.alumnosActivos().map((a) => { const res = WD.resumenAlumno(a.id, tri); const bajos = WD.CAMPOS.filter((c) => res.porCampo[c].nota !== null && res.porCampo[c].nota < limNota); const as = WD.asistAlumno(a.id, r.desde, r.hasta);
      const motivo = [bajos.length ? 'Calificación baja' : '', as.F >= limFaltas ? 'Muchas faltas' : ''].filter(Boolean).join(' y '); return { a, res, bajos, as, motivo }; }).filter((x) => x.motivo); };
  WD.evTabRiesgo = (tri) => {
    const lista = WD.alumnosEnRiesgo(tri);
    return `<div class="row" style="gap:10px"><label class="field" style="max-width:190px"><span>Calificación menor a</span><input class="in" type="number" step="0.5" min="5" max="10" value="${limNota}" data-k="n" onchange="WD.act.riesgoLim(this)"></label><label class="field" style="max-width:150px"><span>o faltas desde</span><input class="in" type="number" min="1" value="${limFaltas}" data-k="f" onchange="WD.act.riesgoLim(this)"></label><span class="small muted" style="flex:1;align-self:flex-end">${lista.length ? `<b>${lista.length}</b> alumno${lista.length === 1 ? '' : 's'} en riesgo en el trimestre ${tri}.` : 'Ningún alumno en riesgo.'}</span></div>
      ${lista.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="c">N°</th><th>Alumno</th><th>Campos bajos</th><th class="c">Promedio</th><th class="c">Faltas</th><th class="c">% asist.</th><th>Motivo</th><th></th></tr></thead><tbody>
        ${lista.map(({ a, res, bajos, as, motivo }) => `<tr><td class="c faint">${esc(a.num || '')}</td><td>${esc(WD.nombreLista(a))}</td><td class="small">${bajos.map((c) => `${WD.CAMPO_CORTO[c]} (${res.porCampo[c].nota})`).join(', ') || '—'}</td><td class="c">${res.promedio ?? '—'}</td><td class="c">${as.F}</td><td class="c">${as.porcentaje ?? '—'}${as.porcentaje !== null ? '%' : ''}</td><td><span class="pill bad">${motivo}</span></td><td class="r"><button class="btn sm" data-act="reporteAlumno" data-id="${a.id}">${WD.icon('imprimir')}</button></td></tr>`).join('')}</tbody></table></div>` : ''}`;
  };
})(window.WD);
