/* Web Docente · Importa el Excel «Evaluación trimestral» (La Tiza Digital): asistencia y calificaciones por contenido y PDA.
   Se lee en el dispositivo, sin IA. Antes de guardar se muestra un resumen; se puede recorrer la asistencia por días hábiles. */
(function (WD) {
  'use strict';
  const { esc } = WD;
  const HOJA_CAMPO = { LENGUAJES: WD.CAMPOS[0], SABERES: WD.CAMPOS[1], ETICA: WD.CAMPOS[2], 'ÉTICA': WD.CAMPOS[2], HUMANO: WD.CAMPOS[3] };
  const fechaXL = (v) => { const n = Number(v); if (!n || n < 30000) return null; const d = new Date(Date.UTC(1899, 11, 30) + n * 864e5); return d.toISOString().slice(0, 10); };
  const clave = (t) => WD.norm(t).replace(/[^a-zñ ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

  // Busca al alumno de la app con el mismo nombre (sin importar el orden de nombre y apellidos)
  function alumnoDe(nombre, crear) {
    const k = clave(nombre); if (!k) return null;
    let a = WD.state.alumnos.find((x) => clave([x.paterno, x.materno, x.nombres].join(' ')) === k);
    if (!a) { const ws = new Set(k.split(' ')); a = WD.state.alumnos.find((x) => { const kx = clave([x.paterno, x.materno, x.nombres].join(' ')).split(' '); return kx.length >= 2 && kx.every((w) => ws.has(w)); }); }
    if (!a && crear) { const w = String(nombre).trim().split(/\s+/); a = { id: WD.uid(), activo: true, num: String(WD.alumnosActivos().length + 1), paterno: w[0] || '', materno: w.length > 2 ? w[1] : '', nombres: w.slice(w.length > 2 ? 2 : 1).join(' ') }; WD.state.alumnos.push(a); }
    return a;
  }
  const filasAlumnos = (rows) => rows.map((r, i) => ({ r, i })).filter(({ r, i }) => i >= 7 && /^\d+$/.test(String(r[0] || '').trim()) && String(r[1] || '').trim());

  WD.leerTiza = async (file) => {
    const H = await WD.readSheets(file); const nom = Object.keys(H); const get = (n) => H[nom.find((x) => WD.norm(x) === WD.norm(n))];
    const asis = get('ASISTENCIA'); if (!asis || !nom.some((x) => HOJA_CAMPO[x.toUpperCase()])) return null;
    const datos = get('DATOS') || []; const triTxt = (datos.find((r) => WD.norm(r[0]) === 'trimestre') || [])[1] || ''; const tri = Number((String(triTxt).match(/\d/) || [])[0]) || (WD.trimestreDe ? WD.trimestreDe(WD.iso(new Date())) : 1);
    // Asistencia: fila 5 = fechas; desde la fila 8, A / F / T
    const filaF = asis[4] || []; const cols = []; filaF.forEach((v, c) => { const f = c >= 2 && fechaXL(v); if (f) cols.push({ c, f }); });
    const asistencia = []; filasAlumnos(asis).forEach(({ r }) => { cols.forEach(({ c, f }) => { const v = String(r[c] || '').trim().toUpperCase(); if (['A', 'F', 'T', 'R', 'J'].includes(v)) asistencia.push({ nombre: r[1], fecha: f, v: v === 'T' ? 'R' : v }); }); });
    // Calificaciones: fila 4 = contenido («8. …»), fila 6 = PDA, fila 7 = nombre de la actividad; columnas «PROM» no cuentan
    const califs = [];
    Object.entries(H).forEach(([hoja, rows]) => {
      const campo = HOJA_CAMPO[hoja.toUpperCase()]; if (!campo) return;
      const r4 = rows[3] || [], r6 = rows[5] || [], r7 = rows[6] || []; const n = Math.max(r4.length, r6.length, r7.length);
      const mapa = []; let ci = null, pi = -1, ini = 0;
      for (let c = 2; c < n; c++) {
        const m = String(r4[c] || '').match(/^\s*(\d+)\.\s*(.+)/); if (m) { ci = Number(m[1]) - 1; pi = -1; }
        const p6 = String(r6[c] || '').trim(); const p7 = String(r7[c] || '').trim();
        if (/^PROM/i.test(p7) || /^PDA\s*\d+$/i.test(p6)) { mapa[c] = null; continue; }
        if (p6) { pi++; ini = c; }
        if (ci === null || pi < 0) continue;
        mapa[c] = { ci, pi, col: c - ini, act: p7 && !/ACTIVIDADES/i.test(p7) && !/o escribe/i.test(p7) ? p7 : '' };
      }
      filasAlumnos(rows).forEach(({ r }) => r.forEach((v, c) => { const m = mapa[c]; if (!m || v === '' || v === null) return; const x = String(v).trim().toUpperCase(); const num = x === 'NE' ? 0 : Number(x); if (x === '' || Number.isNaN(num) || num < 0 || num > 10) return; califs.push({ ...m, nombre: String(r[1]).trim(), campo, v: num }); }));
    });
    const alumnos = filasAlumnos(asis).map(({ r }) => String(r[1]).trim());
    return { archivo: file.name, tri, asistencia, califs, alumnos: [...new Set([...alumnos, ...asistencia.map((x) => x.nombre), ...califs.map((x) => x.nombre)])] };
  };

  // Recorre fechas por días hábiles (lunes a viernes) dentro de un rango
  const habil = (f, d) => { let x = WD.parseISO(f); let k = Math.abs(d); while (k > 0) { x = WD.addDays(x, d > 0 ? 1 : -1); if (x.getDay() !== 0 && x.getDay() !== 6) k--; } return WD.iso(x); };

  WD.aplicarTiza = (datos, { desde = '', mover = 0 } = {}) => {
    const ids = {}; const id = (n) => (ids[n] = ids[n] || (alumnoDe(n, true) || {}).id);
    let na = 0; const dias = new Set();
    datos.asistencia.forEach((x) => { const f = mover && desde && x.fecha >= desde ? habil(x.fecha, mover) : x.fecha; const a = id(x.nombre); if (!a) return; (WD.state.asistencia[f] = WD.state.asistencia[f] || {})[a] = x.v; dias.add(f); na++; });
    // Días registrados: quien no tiene marca ese día cuenta como asistencia (igual que en la app)
    let nc = 0; const acts = {};
    datos.califs.forEach((x) => {
      const k = [x.campo, x.ci, x.pi, x.col].join('|');
      let a = acts[k] || WD.state.actividades.find((y) => y.pdaEval && y.trimestre === datos.tri && y.campo === x.campo && y.pda && y.pda.c === x.ci && y.pda.p === x.pi && (y.col || 0) === x.col);
      if (!a) { const c = WD.catPDA && ((WD.catPDA() || {})[x.campo] || [])[x.ci]; a = { id: WD.uid(), pdaEval: true, trimestre: datos.tri, campo: x.campo, rubro: 'actividades', instrumento: 'nota', criterios: [], valor: null, calif: {}, fecha: WD.iso(new Date()), pda: { c: x.ci, p: x.pi }, col: x.col, nombre: x.act || `${x.ci + 1}. ${c ? c.c : ''} · PDA ${x.pi + 1}${x.col ? ` (${x.col + 1})` : ''}` }; WD.state.actividades.push(a); }
      else if (x.act && /· PDA \d/.test(a.nombre || '')) a.nombre = x.act;
      acts[k] = a; const al = id(x.nombre); if (!al) return; a.calif = a.calif || {}; a.calif[al] = x.v; nc++;
      if (WD.cpTri) { const st = WD.cpTri(datos.tri, x.campo); st.quitados = st.quitados.filter((q) => q !== x.ci); }
    });
    WD.save(); return { na, dias: dias.size, nc, acts: Object.keys(acts).length };
  };

  WD.act.importarTiza = () => document.getElementById('in-tiza')?.click();
  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'in-tiza' || !e.target.files.length) return; const f = e.target.files[0]; e.target.value = '';
    let d; try { if (WD.cargarPDA && WD.gradoNum && WD.gradoNum()) await WD.cargarPDA(); d = await WD.leerTiza(f); } catch (err) { console.warn(err); WD.toast('No pude leer el Excel: ' + (err.message || err), 5000); return; }
    if (!d) { WD.toast('Este Excel no tiene las hojas ASISTENCIA y de campos formativos.', 5000); return; }
    const fechas = [...new Set(d.asistencia.map((x) => x.fecha))].sort(); const nuevos = d.alumnos.filter((n) => !alumnoDe(n, false));
    const porCampo = WD.CAMPOS.map((c) => [c, d.califs.filter((x) => x.campo === c).length]).filter((x) => x[1]);
    // Sugerencia: si hay fechas «en el futuro» justo después de un hueco de días hábiles, lo más seguro es que se recorrieron
    let sug = null; const hoy = WD.iso(new Date());
    if (fechas.length && fechas[fechas.length - 1] > hoy) {
      for (let i = fechas.length - 1; i > 0; i--) { let g = 0, x = fechas[i - 1]; while ((x = habil(x, 1)) < fechas[i]) g++;
        if (g > 0) { if (habil(fechas[fechas.length - 1], -g) <= hoy) sug = { desde: fechas[i], mover: -g }; break; } }
    }
    const fl = (x) => WD.parseISO(x).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });
    const m = WD.modal(`<div class="row"><h2 style="flex:1">Importar «${esc(d.archivo)}»</h2><button class="x" data-act="cerrarModal" aria-label="Cerrar">×</button></div>
      <div class="stack small">
        <p style="margin:0"><b>Asistencia:</b> ${d.asistencia.length} marcas en ${fechas.length} días${fechas.length ? ` (${fl(fechas[0])} a ${fl(fechas[fechas.length - 1])})` : ''}.</p>
        <p style="margin:0"><b>Calificaciones (Trimestre ${d.tri}):</b> ${d.califs.length}${porCampo.length ? ' · ' + porCampo.map(([c, n]) => `${WD.CAMPO_CORTO[c]} ${n}`).join(' · ') : ''}. Van a Evaluación › Por contenido y PDA, en su contenido y PDA.</p>
        ${nuevos.length ? `<p class="note" style="margin:0">${nuevos.length} alumno${nuevos.length === 1 ? '' : 's'} no está${nuevos.length === 1 ? '' : 'n'} en tu grupo y se agregará${nuevos.length === 1 ? '' : 'n'}: ${esc(nuevos.slice(0, 6).join(', '))}${nuevos.length > 6 ? '…' : ''}</p>` : '<p class="muted" style="margin:0">Todos los alumnos coinciden con tu grupo.</p>'}
        ${fechas.length ? `<div class="card flat stack" style="gap:6px"><b>¿La asistencia quedó recorrida?</b>${sug ? `<span class="tiny">Hay días capturados después de hoy y un hueco de ${-sug.mover} día${sug.mover === -1 ? '' : 's'} antes: te sugiero recorrerlos. Revisa y cambia si no es así.</span>` : ''}<div class="row" style="gap:6px;flex-wrap:wrap">Desde el <select id="tz-desde">${fechas.map((x) => `<option value="${x}" ${sug && sug.desde === x ? 'selected' : ''}>${fl(x)}</option>`).join('')}</select> mover <select id="tz-mover">${[-3, -2, -1, 0, 1, 2, 3].map((n) => `<option value="${n}" ${n === (sug ? sug.mover : 0) ? 'selected' : ''}>${n === 0 ? 'no mover' : `${Math.abs(n)} día${Math.abs(n) === 1 ? '' : 's'} hábil${Math.abs(n) === 1 ? '' : 'es'} ${n < 0 ? 'antes' : 'después'}`}</option>`).join('')}</select></div><span class="tiny muted" id="tz-vista"></span></div>` : ''}
      </div>
      <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="cerrarModal">Cancelar</button><button class="btn pri" id="tz-ok">Importar</button></div>`);
    const vista = () => { const de = m.querySelector('#tz-desde'), mv = m.querySelector('#tz-mover'), out = m.querySelector('#tz-vista'); if (!de || !out) return; const n = Number(mv.value); const afect = fechas.filter((x) => x >= de.value); out.textContent = n ? afect.map((x) => `${fl(x)} → ${fl(habil(x, n))}`).join(' · ') : 'Las fechas quedan como en el Excel.'; };
    m.querySelectorAll('#tz-desde,#tz-mover').forEach((s) => { s.onchange = vista; }); vista();
    m.querySelector('#tz-ok').onclick = () => {
      const r = WD.aplicarTiza(d, { desde: m.querySelector('#tz-desde')?.value || '', mover: Number(m.querySelector('#tz-mover')?.value || 0) });
      WD.cerrarModal(); WD.refrescar(); WD.toast(`Listo: ${r.na} marcas de asistencia (${r.dias} días) y ${r.nc} calificaciones en ${r.acts} actividades.`, 6000);
    };
  });
})(window.WD);
