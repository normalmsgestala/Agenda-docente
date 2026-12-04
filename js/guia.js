/* Web Docente · Guías del docente: la planeación, la libreta modelo y la presentación de clase en PDF.
   Se guardan completas en el dispositivo (y una copia en tu Drive), se ubica qué páginas son de cada día
   y se abren por fecha desde Inicio o desde la sesión. Todo se lee en el dispositivo, sin IA. */
(function (WD) {
  'use strict';
  const { esc } = WD;
  const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const DIA = '(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)';
  const RE_FECHA = new RegExp(DIA + ',?\\s+(\\d{1,2})\\s+de\\s+([a-záéíóú]+)(?:\\s+(?:de|del)\\s+(\\d{4}))?', 'i');
  WD.TIPOS_GUIA = { plan: 'Planeación del día', libreta: 'Libreta modelo', pres: 'Presentación', otro: 'Guía' };
  const ICONO = { plan: 'documento', libreta: 'agenda', pres: 'proyector', otro: 'documento' };

  const anioDe = (mes) => { const c = String((WD.state.escuela || {}).ciclo || '').match(/(\d{4})/); const a = c ? Number(c[1]) : new Date().getFullYear() - (new Date().getMonth() < 7 ? 1 : 0); return mes >= 8 ? a : a + 1; };
  // Fecha del encabezado de una página (solo los primeros renglones, para no confundirse con fechas dentro del texto)
  function fechaDePagina(pg) {
    for (const r of pg.slice(0, 3)) {
      const t = r.txt.replace(/\s+/g, ' '); const m = t.match(RE_FECHA); if (!m) continue;
      if (!(WD.norm(t).startsWith(WD.norm(m[1])) || /del d[ií]a/i.test(t))) continue;
      const mes = MESES[WD.norm(m[3])]; if (!mes) continue;
      return `${m[4] || anioDe(mes)}-${WD.pad(mes)}-${WD.pad(Number(m[2]))}`;
    }
    return null;
  }
  WD.tipoGuia = (filas) => {
    const ini = filas.slice(0, 6).flat().map((r) => r.txt).join(' ');
    if (WD.esPlanDia && WD.esPlanDia(filas)) return 'plan';
    if (/plandeclasedeldia/.test(WD.norm(ini).replace(/\s/g, ''))) return 'pres';
    if (WD.esLibreta && WD.esLibreta(filas.map((pg) => pg.map((r) => r.txt)))) return 'libreta';
    return 'otro';
  };
  // { 'AAAA-MM-DD': [primera, última] } (páginas desde 1). Las portadas «Semana N» se juntan con el día que sigue.
  WD.indiceGuia = (filas) => {
    const dias = {}; let cur = null, pend = null;
    filas.forEach((pg, i) => {
      const p = i + 1; const f = fechaDePagina(pg);
      if (f) { cur = f; const d = (dias[f] = dias[f] || [pend || p, p]); d[0] = Math.min(d[0], pend || p); d[1] = Math.max(d[1], p); pend = null; return; }
      if (pg[0] && /^Semana\s+\d/i.test(pg[0].txt)) { pend = pend || p; return; }
      if (cur && !pend) dias[cur][1] = Math.max(dias[cur][1], p);
    });
    return dias;
  };

  const lista = () => (WD.state.guias = WD.state.guias || []);
  const clave = (g) => 'guia:' + g.id;
  WD.guiasDe = (fecha) => lista().filter((g) => g.dias && g.dias[fecha]).sort((a, b) => ['plan', 'libreta', 'pres', 'otro'].indexOf(a.tipo) - ['plan', 'libreta', 'pres', 'otro'].indexOf(b.tipo));

  // Guarda el PDF como guía (si ya hay una del mismo tipo que cubre esas fechas, la reemplaza)
  WD.guardarGuia = async (file, filas) => {
    const dias = WD.indiceGuia(filas); const fs = Object.keys(dias).sort(); if (!fs.length) return null;
    const tipo = WD.tipoGuia(filas);
    const g = { id: WD.uid(), tipo, nombre: file.name.replace(/\.pdf$/i, ''), paginas: filas.length, dias, desde: fs[0], hasta: fs[fs.length - 1], subida: Date.now(), tam: file.size };
    const viejas = lista().filter((x) => x.tipo === tipo && x.desde <= g.hasta && x.hasta >= g.desde && (tipo !== 'otro' || x.nombre === g.nombre));
    for (const v of viejas) { await WD.kv.del(clave(v)); if (v.driveId && WD.google && WD.google.borrarArchivo) WD.google.borrarArchivo(v.driveId).catch(() => {}); }
    WD.state.guias = lista().filter((x) => !viejas.includes(x));
    await WD.kv.set(clave(g), new Blob([await file.arrayBuffer()], { type: 'application/pdf' }));
    WD.state.guias.push(g); WD.save();
    // Copia en tu Drive para abrirla en tus otros dispositivos
    if (WD.google && WD.google.subirGuia && WD.google.estado.modo === 'google') {
      WD.google.subirGuia(file.name, file).then((id) => { if (id) { g.driveId = id; WD.save(); } }).catch((e) => console.warn('Guía no subida a Drive', e));
    }
    return g;
  };
  async function blobDe(g) {
    let b = await WD.kv.get(clave(g)); if (b) return b;
    if (g.driveId && WD.google && WD.google.bajarArchivo && WD.google.estado.modo === 'google') {
      WD.toast('Bajando la guía de tu Drive…', 4000); b = await WD.google.bajarArchivo(g.driveId);
      if (b) { await WD.kv.set(clave(g), b); return b; }
    }
    return null;
  }

  /* ---------- Visor: páginas del día, una por una; pantalla completa para proyectar ---------- */
  let pdfjs = null;
  async function lib() {
    if (pdfjs) return pdfjs; const base = new URL('js/lib/pdfjs/', location.href).href;
    pdfjs = await import(`${base}pdf.min.js?v=${WD.VERSION}`); pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.js?v=${WD.VERSION}`; return pdfjs;
  }
  WD.verGuia = async (id, fecha) => {
    const g = lista().find((x) => x.id === id); if (!g) return;
    const b = await blobDe(g); if (!b) { WD.toast('Esta guía no está en este dispositivo. Súbela otra vez en Planeación › Guías.', 5000); return; }
    const r = (fecha && g.dias[fecha]) || [1, g.paginas]; let p = r[0];
    const ov = document.createElement('div'); ov.className = 'visor'; ov.tabIndex = -1;
    ov.innerHTML = `<div class="visor-bar"><b>${esc(WD.TIPOS_GUIA[g.tipo])}${fecha ? ' · ' + esc(WD.fechaLarga(fecha)) : ''}</b><span class="visor-n tiny"></span><span style="flex:1"></span>
      <button class="btn sm" data-v="full">Pantalla completa</button><button class="btn sm" data-v="todo">${fecha ? 'Todo el archivo' : ''}</button><button class="btn sm" data-v="x" aria-label="Cerrar">✕</button></div>
      <div class="visor-hoja"><button class="visor-flecha" data-v="ant" aria-label="Anterior">‹</button><canvas></canvas><button class="visor-flecha" data-v="sig" aria-label="Siguiente">›</button></div>`;
    if (!fecha) ov.querySelector('[data-v=todo]').remove();
    document.body.appendChild(ov); ov.focus();
    const cv = ov.querySelector('canvas'); const n = ov.querySelector('.visor-n');
    let doc, tarea, ini = r[0], fin = r[1], pintando = false, otra = null;
    try { const L = await lib(); tarea = L.getDocument({ data: new Uint8Array(await b.arrayBuffer()), isEvalSupported: false, verbosity: 0 }); doc = await tarea.promise; }
    catch (e) { ov.remove(); WD.toast('No pude abrir el PDF: ' + (e.message || e), 5000); return; }
    async function pintar() {
      if (pintando) { otra = true; return; } pintando = true;
      try {
        const pg = await doc.getPage(p); const caja = ov.querySelector('.visor-hoja'); const v1 = pg.getViewport({ scale: 1 });
        const esc1 = Math.min((caja.clientWidth - 8) / v1.width, (caja.clientHeight - 8) / v1.height); const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const vp = pg.getViewport({ scale: esc1 * dpr }); cv.width = vp.width; cv.height = vp.height; cv.style.width = vp.width / dpr + 'px'; cv.style.height = vp.height / dpr + 'px';
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; pg.cleanup();
        n.textContent = `${p - ini + 1} de ${fin - ini + 1}`;
      } finally { pintando = false; if (otra) { otra = false; pintar(); } }
    }
    const ir = (d) => { const q = Math.min(fin, Math.max(ini, p + d)); if (q !== p) { p = q; pintar(); } };
    const cerrar = () => { ov.remove(); document.removeEventListener('keydown', tecla); window.removeEventListener('resize', pintar); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_) {} try { tarea.destroy(); } catch (_) {} };
    const tecla = (e) => { if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); ir(1); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); ir(-1); } else if (e.key === 'Escape' && !document.fullscreenElement) cerrar(); };
    document.addEventListener('keydown', tecla); window.addEventListener('resize', pintar);
    ov.addEventListener('click', (e) => {
      const v = e.target.closest('[data-v]')?.dataset.v; if (!v) return;
      if (v === 'x') cerrar(); else if (v === 'ant') ir(-1); else if (v === 'sig') ir(1);
      else if (v === 'todo') { ini = 1; fin = g.paginas; pintar(); e.target.remove(); }
      else if (v === 'full') { const el = ov; (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el); ov.classList.toggle('lleno'); setTimeout(pintar, 300); }
    });
    let x0 = null; ov.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    ov.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) ir(dx < 0 ? 1 : -1); x0 = null; }, { passive: true });
    pintar();
  };
  WD.act.verGuia = (el) => WD.verGuia(el.dataset.id, el.dataset.fecha || '');
  WD.act.quitarGuia = async (el) => {
    const g = lista().find((x) => x.id === el.dataset.id); if (!g || !confirm(`¿Quitar «${g.nombre}» de la app?`)) return;
    await WD.kv.del(clave(g)); if (g.driveId && WD.google && WD.google.borrarArchivo) WD.google.borrarArchivo(g.driveId).catch(() => {});
    WD.state.guias = lista().filter((x) => x !== g); WD.save(); WD.refrescar();
  };
  // Botones para un día (Inicio y detalle de la sesión)
  WD.botonesGuia = (fecha, cls = 'btn sm') => WD.guiasDe(fecha).map((g) => `<button class="${cls}" data-act="verGuia" data-id="${g.id}" data-fecha="${fecha}">${WD.icon ? WD.icon(ICONO[g.tipo]) : ''} ${esc(WD.TIPOS_GUIA[g.tipo])}</button>`).join('');
  // Lista en Planeación
  WD.listaGuiasHTML = () => {
    const gs = lista(); const fl = (f) => WD.parseISO(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    return `<div class="card stack"><div class="row"><h2 style="flex:1">Mis guías</h2><label class="btn sm">${WD.icon ? WD.icon('subir') : ''} Subir guía (PDF)<input type="file" id="in-guia" accept="application/pdf,.pdf" multiple hidden></label></div>
      <p class="small muted">Planeación, libreta modelo y presentaciones de clase completas. La app ubica las páginas de cada día y te las abre desde Inicio. Se leen en tu dispositivo, sin IA.</p>
      ${gs.length ? `<div class="stack">${gs.map((g) => `<div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill">${esc(WD.TIPOS_GUIA[g.tipo])}</span><span class="small" style="flex:1;min-width:160px">${esc(g.nombre)} <span class="tiny muted">· ${Object.keys(g.dias).length} días · ${g.paginas} págs. · ${fl(g.desde)} a ${fl(g.hasta)}</span></span><button class="btn sm" data-act="verGuia" data-id="${g.id}">Abrir</button><button class="btn sm ghost" data-act="quitarGuia" data-id="${g.id}">Quitar</button></div>`).join('')}</div>` : '<p class="small faint">Aún no subes guías.</p>'}</div>`;
  };
  WD.subirGuias = async (files) => {
    const hechas = []; const malos = [];
    for (const f of files) {
      try { WD.toast(`Leyendo «${f.name}»…`, 3000); const filas = await WD.pdfFilas(f, 2000, (p, n) => WD.toast(`Ubicando los días de «${f.name}»… página ${p} de ${n}`, 2500));
        const g = await WD.guardarGuia(f, filas); if (g) hechas.push(g); else malos.push(f.name); } catch (e) { console.warn(e); malos.push(f.name); }
    }
    WD.refrescar();
    WD.petDecir(`${hechas.length ? `Guardé ${hechas.map((g) => `${WD.TIPOS_GUIA[g.tipo].toLowerCase()} (${Object.keys(g.dias).length} días)`).join(', ')}. En Inicio ya puedes abrir la de cada día.` : ''}${malos.length ? ` No encontré fechas en: ${malos.join(', ')}.` : ''}`, 'inicio');
  };
  document.addEventListener('change', (e) => { if (e.target.id === 'in-guia' && e.target.files.length) { const fs = [...e.target.files]; e.target.value = ''; WD.subirGuias(fs); } });
})(window.WD);
