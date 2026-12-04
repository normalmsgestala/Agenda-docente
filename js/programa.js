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
  // Contenidos de la planeación que no vienen en el catálogo: se guardan aparte (índice desde 1000) con los PDA de la planeación
  const BASE_EXTRA = 1000;
  const extras = (campo) => { const g = WD.gradoNum(); const s = WD.state; if (!s.contExtra || typeof s.contExtra !== 'object') s.contExtra = {}; const x = (s.contExtra[g] = s.contExtra[g] || {}); return (x[campo] = x[campo] || []); };
  const contDe = (campo, ci) => (ci >= BASE_EXTRA ? extras(campo)[ci - BASE_EXTRA] : contenidos(campo)[ci]);
  WD.contDe = contDe;
  const limpiarPDA = (t) => String(t || '').replace(/^\s*P\d+\s*[:.]\s*/, '').replace(/…$/, '').trim();
  const extraDeSesion = (campo, s) => {
    const txt = String(s.contenido || '').trim(); if (txt.length < 8) return null; const xs = extras(campo); const k = WD.norm(txt);
    let i = xs.findIndex((x) => WD.norm(x.c) === k); if (i < 0) { xs.push({ c: txt, p: [] }); i = xs.length - 1; WD.save(); }
    const e = xs[i]; let cambio = false;
    (s.pdaTexto && s.pdaTexto.length ? s.pdaTexto : [s.pda]).map(limpiarPDA).filter((t) => t.length > 8).forEach((t) => { if (!e.p.some((p) => WD.norm(p.t) === WD.norm(t))) { e.p.push({ t, i: [] }); cambio = true; } });
    const GEN = 'Evaluación del contenido (este contenido no está en el catálogo de tu grado)';
    // Si ya llegaron los PDA reales de la planeación, se quita la columna genérica (solo si aún no tiene calificaciones)
    if (e.p.length > 1 && e.p.some((p) => p.t === GEN) && !WD.state.actividades.some((a) => a.pdaEval && a.campo === campo && a.pda && a.pda.c === BASE_EXTRA + i)) { e.p = e.p.filter((p) => p.t !== GEN); cambio = true; }
    if (!e.p.length) { e.p.push({ t: GEN, i: [] }); cambio = true; }
    if (cambio) WD.save(); return BASE_EXTRA + i;
  };
  WD.pdaDe = (act) => { if (!act || !act.pda) return null; const c = contDe(act.campo, act.pda.c); const p = c && c.p[act.pda.p]; return p ? { contenido: c.c, pda: p.t, indicadores: p.i, ci: act.pda.c, pi: act.pda.p } : null; };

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
    return 0; // desde v51 la planeación ya no crea actividades: solo aporta sus contenidos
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
  WD.notaPDA = (alId, tri, campo, ci, pi) => {
    const acts = WD.state.actividades.filter((a) => a.trimestre === tri && a.campo === campo && a.pda && a.pda.c === ci && (pi === undefined || a.pda.p === pi));
    if (pi !== undefined) return prom(acts.map((a) => WD.califActividad(a, alId)));
    return prom([...new Set(acts.map((a) => a.pda.p))].map((p) => prom(acts.filter((a) => a.pda.p === p).map((a) => WD.califActividad(a, alId)))));
  };
  WD.detalleContenidos = (alId, tri) => {
    const out = []; WD.CAMPOS.forEach((campo) => { const vistos = new Set(WD.state.actividades.filter((a) => a.trimestre === tri && a.campo === campo && a.pda).map((a) => a.pda.c));
      [...vistos].sort((x, y) => x - y).forEach((ci) => { const n = WD.notaPDA(alId, tri, campo, ci); const c = contDe(campo, ci); if (c && n !== null) out.push({ campo, contenido: c.c, nota: n }); }); });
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

  /* ---------- Evaluar por contenido y PDA (como las hojas por campo del Excel) ----------
     De la planeación solo se toma el CONTENIDO de cada sesión; en Evaluación aparecen sus PDA y eso es lo que se califica. */
  const CP = () => { if (!WD.state.contPDA || typeof WD.state.contPDA !== 'object') WD.state.contPDA = {}; return WD.state.contPDA; };
  const cpTri = (tri, campo) => { const t = (CP()[tri] = CP()[tri] || {}); return (t[campo] = t[campo] || { extra: [], quitados: [] }); };
  WD.cpTri = cpTri;
  WD.buscarContenido = (campo, texto, pdas) => {
    const cs = contenidos(campo); if (!cs.length || !texto) return null; const t = palabras(texto);
    let mejor = -1, ms = 0; cs.forEach((c, ci) => { const x = parecido(t, palabras(c.c)); if (x > ms) { ms = x; mejor = ci; } });
    if (ms >= 0.5) return mejor;
    const m = WD.buscarPDA(campo, texto, pdas); return m ? m.c : null;
  };
  // Contenidos que se evalúan en el trimestre: los de las sesiones de la planeación + los que agregues
  WD.contenidosTri = (tri, campo) => {
    if (!WD.catPDA()) return [];
    const st = cpTri(tri, campo); const out = new Map();
    WD.state.planeaciones.forEach((p) => p.sesiones.forEach((s) => {
      if (s.campo !== campo || !s.fecha || WD.trimestreDe(s.fecha) !== tri) return;
      // una sesión puede traer dos contenidos («Pensamiento científico: … *Pensamiento matemático: …»); los PDA van con el primero
      (s.contenidos && s.contenidos.length ? s.contenidos : [s.contenido]).forEach((cont, k) => {
        const ss = k ? { ...s, contenido: cont, pdaTexto: [], pda: '' } : { ...s, contenido: cont };
        let ci = WD.buscarContenido(campo, cont, k ? [] : (s.pdaTexto && s.pdaTexto.length ? s.pdaTexto : [s.pda])); if (ci === null || ci === undefined) ci = extraDeSesion(campo, ss); if (ci === null || ci === undefined) return;
        const x = out.get(ci) || { ci, planeacion: [], desde: s.fecha, hasta: s.fecha }; if (!x.planeacion.includes(s)) x.planeacion.push(s); if (s.fecha < x.desde) x.desde = s.fecha; if (s.fecha > x.hasta) x.hasta = s.fecha; out.set(ci, x);
      });
    }));
    st.extra.forEach((ci) => { if (!out.has(ci)) out.set(ci, { ci, planeacion: [], manual: true }); });
    WD.state.actividades.forEach((a) => { if (a.pdaEval && a.trimestre === tri && a.campo === campo && a.pda && !out.has(a.pda.c)) out.set(a.pda.c, { ci: a.pda.c, planeacion: [], manual: true }); });
    return [...out.values()].filter((x) => !st.quitados.includes(x.ci) || WD.state.actividades.some((a) => a.pdaEval && a.trimestre === tri && a.campo === campo && a.pda?.c === x.ci)).sort((a, b) => a.ci - b.ci);
  };
  // Columnas (actividades) de un PDA: al menos una
  const colsPDA = (tri, campo, ci, pi) => WD.state.actividades.filter((a) => a.pdaEval && a.trimestre === tri && a.campo === campo && a.pda && a.pda.c === ci && a.pda.p === pi).sort((x, y) => (x.col || 0) - (y.col || 0));
  const nuevaCol = (tri, campo, ci, pi, col) => { const c = contDe(campo, ci); const a = { id: WD.uid(), pdaEval: true, trimestre: tri, campo, rubro: 'actividades', instrumento: 'nota', criterios: [], valor: null, calif: {}, fecha: WD.iso(new Date()), pda: { c: ci, p: pi }, col, nombre: `${ci + 1}. ${c ? c.c : ''} · PDA ${pi + 1}${col ? ` (${col + 1})` : ''}` }; WD.state.actividades.push(a); return a; };
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.classList || !t.classList.contains('pda-cal')) return;
    const { tri, campo, ci, pi, col, al } = t.dataset; let a = t.dataset.a && WD.state.actividades.find((x) => x.id === t.dataset.a);
    if (!a) { if (t.value === '') return; a = nuevaCol(Number(tri), campo, Number(ci), Number(pi), Number(col)); }
    a.calif = a.calif || {}; if (t.value === '') delete a.calif[al]; else a.calif[al] = t.value === 'NE' ? 0 : Number(t.value);
    WD.save(); WD.refrescar();
  });
  WD.act.pdaMasCol = (el) => { const { tri, campo, ci, pi } = el.dataset; const n = colsPDA(Number(tri), campo, Number(ci), Number(pi)); const cols = n.length || 1; if (!n.length) nuevaCol(Number(tri), campo, Number(ci), Number(pi), 0); const a = nuevaCol(Number(tri), campo, Number(ci), Number(pi), cols); const nom = prompt('¿Cómo se llama esta actividad? (opcional)', ''); if (nom && nom.trim()) a.nombre = nom.trim(); WD.save(); WD.refrescar(); };
  WD.act.pdaColNombre = (el) => { const a = WD.state.actividades.find((x) => x.id === el.dataset.a); if (!a) return; const nom = prompt('Nombre de la actividad', a.nombre || ''); if (nom === null) return; a.nombre = nom.trim() || a.nombre; WD.save(); WD.refrescar(); };
  WD.act.pdaColBorrar = async (el) => { const a = WD.state.actividades.find((x) => x.id === el.dataset.a); if (!a) return; if (!(await WD.confirmar('Quitar columna', `Se borran las calificaciones de «${esc(a.nombre)}».`, 'Quitar', true))) return; WD.state.actividades = WD.state.actividades.filter((x) => x !== a); WD.save(); WD.refrescar(); };
  WD.act.contAgregar = (el) => {
    const { tri, campo } = el.dataset; const ya = new Set(WD.contenidosTri(Number(tri), campo).map((x) => x.ci));
    const m = WD.modal(`<div class="row"><h2 style="flex:1">Agregar contenido</h2><button class="x" data-act="cerrarModal" aria-label="Cerrar">×</button></div>
      <p class="small muted" style="margin:0">${esc(campo)} · ${WD.gradoNum()}° · Trimestre ${tri}</p>
      <div class="stack" style="gap:6px;max-height:60vh;overflow:auto">${contenidos(campo).map((c, ci) => `<button class="card row dg-ap" data-ci="${ci}" ${ya.has(ci) ? 'disabled style="opacity:.5"' : ''}><span style="flex:1;text-align:left"><b>${ci + 1}.</b> ${esc(c.c)}<div class="tiny muted">${c.p.length} PDA</div></span>${ya.has(ci) ? '<span class="pill ok">Ya está</span>' : ''}</button>`).join('')}</div>`);
    m.querySelectorAll('[data-ci]').forEach((b) => { b.onclick = () => { const ci = Number(b.dataset.ci); const st = cpTri(Number(tri), campo); st.quitados = st.quitados.filter((x) => x !== ci); if (!st.extra.includes(ci)) st.extra.push(ci); WD.save(); WD.cerrarModal(); WD.refrescar(); }; });
  };
  WD.act.contQuitar = async (el) => { const { tri, campo, ci } = el.dataset; if (WD.state.actividades.some((a) => a.pdaEval && a.trimestre === Number(tri) && a.campo === campo && a.pda?.c === Number(ci) && Object.keys(a.calif || {}).length)) { WD.toast('Este contenido ya tiene calificaciones; bórralas primero.'); return; }
    const st = cpTri(Number(tri), campo); st.extra = st.extra.filter((x) => x !== Number(ci)); if (!st.quitados.includes(Number(ci))) st.quitados.push(Number(ci)); WD.state.actividades = WD.state.actividades.filter((a) => !(a.pdaEval && a.trimestre === Number(tri) && a.campo === campo && a.pda?.c === Number(ci))); WD.save(); WD.refrescar(); };
  WD.irContenido = (campo, tri) => { campoPDA = campo; WD.evIrTab && WD.evIrTab('pda', tri); };

  const OPC = ['', '10', '9', '8', '7', '6', '5', 'NE'];
  const abiertos = new Map(); // lo que el docente abrió o cerró (dura mientras la app está abierta)
  document.addEventListener('toggle', (e) => { const d = e.target; if (d.dataset && d.dataset.ab) abiertos.set(d.dataset.ab, d.open); }, true);
  const selCal = (a, al, d) => { const v = a ? a.calif?.[al] : undefined; const val = v === 0 ? 'NE' : v === undefined || v === null ? '' : String(v);
    return `<select class="pda-cal ${val === 'NE' ? 'ne' : ''}" aria-label="Calificación" data-tri="${d.tri}" data-campo="${esc(d.campo)}" data-ci="${d.ci}" data-pi="${d.pi}" data-col="${d.col}" data-al="${al}" ${a ? `data-a="${a.id}"` : ''}>${(OPC.includes(val) ? OPC : [...OPC, val]).map((o) => `<option ${o === val ? 'selected' : ''} value="${o}">${o || '·'}</option>`).join('')}</select>`; };

  WD.evTabPDA = (tri, als) => {
    if (!WD.gradoNum()) return '<div class="empty"><h3>¿Qué grado das?</h3><p class="small">Escríbelo en Escuela y aquí aparecen los contenidos y PDA de tu grado.</p><a class="btn pri" href="#escuela">Ir a Escuela</a></div>';
    const cat = WD.catPDA(); if (!cat) return '<p class="muted">Cargando los contenidos y PDA de tu grado…</p>';
    const campo = campoPDA || WD.CAMPOS[0]; const cs = cat[campo] || []; const lista = WD.contenidosTri(tri, campo);
    const totPDA = cs.reduce((t, c) => t + c.p.length, 0);
    const evaluados = new Set(WD.state.actividades.filter((a) => a.pdaEval && a.trimestre === tri && a.campo === campo && a.pda && Object.keys(a.calif || {}).length).map((a) => `${a.pda.c}.${a.pda.p}`));
    const corta = (f) => WD.parseISO(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '');
    // Divulgación progresiva: solo se abre el contenido que se está viendo hoy (o el primero); los demás se abren con un toque
    const hoyS = WD.iso(new Date()); const kAb = (ci) => `${tri}|${campo}|${ci}`;
    const enCurso = lista.find((x) => x.desde && x.desde <= hoyS && hoyS <= (x.hasta || x.desde)) || lista.find((x) => x.desde && x.desde > hoyS) || lista[0];
    const abierto = (ci) => (abiertos.has(kAb(ci)) ? abiertos.get(kAb(ci)) : enCurso && enCurso.ci === ci);
    const tarjeta = ({ ci, planeacion, desde, hasta, manual }) => {
      const c = contDe(campo, ci); if (!c) return ''; const esExtra = ci >= BASE_EXTRA;
      const grupos = c.p.map((p, pi) => { const cols = colsPDA(tri, campo, ci, pi); return { p, pi, cols: cols.length ? cols : [null] }; });
      const d0 = { tri, campo, ci };
      const nP = c.p.length, nEv = c.p.filter((_, pi) => evaluados.has(`${ci}.${pi}`)).length;
      return `<details class="card" ${abierto(ci) ? 'open' : ''} data-ab="${kAb(ci)}" style="padding:0"><summary style="cursor:pointer;padding:14px 16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b style="flex:1;min-width:220px">${esExtra ? '' : `${ci + 1}. `}${esc(c.c)}</b><span class="pill ${nEv === nP ? 'ok' : ''}" title="PDA con calificaciones">${nEv} de ${nP} PDA</span>${esExtra ? '<span class="pill warn" title="Este contenido no está en el catálogo de tu grado: sus PDA se tomaron de tu planeación">PDA de tu planeación</span>' : ''}
          ${planeacion.length ? `<span class="pill">De tu planeación · ${corta(desde)}${hasta !== desde ? `–${corta(hasta)}` : ''}</span>` : '<span class="pill">Agregado</span>'}
          <button class="btn sm ghost" data-act="contQuitar" data-tri="${tri}" data-campo="${esc(campo)}" data-ci="${ci}" title="Quitar este contenido del trimestre">Quitar</button></summary>
        <div class="tbl-wrap" style="margin:0 12px 12px"><table class="tbl pda-tbl"><thead>
          <tr><th class="c" rowspan="2">N°</th><th rowspan="2">Alumno</th>${grupos.map(({ p, pi, cols }) => `<th class="c pda-h" colspan="${cols.length + (cols.length > 1 ? 1 : 0)}" title="${esc(p.t)}"><div class="pda-t"><b>PDA ${pi + 1}</b> ${esc(p.t)}</div><button class="btn sm ghost" data-act="pdaMasCol" data-tri="${tri}" data-campo="${esc(campo)}" data-ci="${ci}" data-pi="${pi}" title="Agregar otra actividad a este PDA">+ actividad</button></th>`).join('')}<th class="c" rowspan="2">Prom.<br>cont.</th></tr>
          <tr>${grupos.map(({ cols }) => cols.map((a, k) => `<th class="c tiny">${a && cols.length > 1 ? `<button class="link tiny" data-act="pdaColNombre" data-a="${a.id}" title="${esc(a.nombre)}">Act. ${k + 1}</button> <button class="link tiny" data-act="pdaColBorrar" data-a="${a.id}" aria-label="Quitar">×</button>` : 'Calif.'}</th>`).join('') + (cols.length > 1 ? '<th class="c tiny">Prom.</th>' : '')).join('')}</tr></thead>
          <tbody>${als.map((al) => `<tr><td class="c faint">${esc(al.num || '')}</td><td style="white-space:nowrap">${esc(WD.nombreLista(al))}</td>${grupos.map(({ pi, cols }) => cols.map((a, k) => `<td class="c">${selCal(a, al.id, { ...d0, pi, col: a ? a.col || 0 : k })}</td>`).join('') + (cols.length > 1 ? celda(WD.notaPDA(al.id, tri, campo, ci, pi)) : '')).join('')}${celda(WD.notaPDA(al.id, tri, campo, ci)).replace('<td class="c">', '<td class="c" style="background:var(--surface-2)">')}</tr>`).join('')}</tbody></table></div>
        ${planeacion.length ? `<p class="tiny muted" style="margin:-4px 16px 12px">Sesiones: ${planeacion.map((s) => `${esc(corta(s.fecha))}${s.titulo ? ' · ' + esc(s.titulo) : ''}`).join(' | ')}</p>` : ''}</details>`;
    };
    return `<div class="row"><div class="tabs">${WD.CAMPOS.map((c) => `<button class="${c === campo ? 'on' : ''}" data-act="evCampoPDA" data-c="${esc(c)}">${WD.CAMPO_CORTO[c]}</button>`).join('')}</div><span style="flex:1"></span><button class="btn sm" data-act="contAgregar" data-tri="${tri}" data-campo="${esc(campo)}">${WD.icon('mas')} Agregar contenido</button></div>
      <div class="card row" style="gap:16px"><div style="flex:1;min-width:200px"><b>${evaluados.size} de ${totPDA}</b> PDA de ${esc(WD.CAMPO_CORTO[campo])} evaluados en el trimestre ${tri}<div style="height:8px;border-radius:4px;background:var(--surface-2);margin-top:6px;overflow:hidden"><i style="display:block;height:100%;width:${totPDA ? (100 * evaluados.size) / totPDA : 0}%;background:var(--accent)"></i></div></div>
        <span class="small muted">${lista.length} contenido${lista.length === 1 ? '' : 's'} en el trimestre</span></div>
      ${lista.length ? lista.map(tarjeta).join('') : `<div class="empty"><h3>Aún no hay contenidos de ${esc(WD.CAMPO_CORTO[campo])} en el trimestre ${tri}</h3><p class="small">Aparecen solos con los contenidos de tu planeación. También puedes agregarlos tú.</p><button class="btn pri" data-act="contAgregar" data-tri="${tri}" data-campo="${esc(campo)}">${WD.icon('mas')} Agregar contenido</button></div>`}
      <p class="tiny muted">Elige la calificación de cada alumno en cada PDA (· = sin calificar, NE = no entregó). «+ actividad» agrega otra columna al PDA y se promedian. Toca el título del contenido para plegarlo. Niveles: Sobresaliente 9-10 · Satisfactorio 8 · En proceso 6-7 · Requiere apoyo menos de 6.</p>`;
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
