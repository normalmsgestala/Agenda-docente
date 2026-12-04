/* Web Docente · Lee sin IA la «Planeación didáctica del día» en PDF (un día por hoja, varias semanas o un trimestre).
   De cada sesión toma: fecha y hora, campo, proyecto (P#) y título, sesión n de m y fases, CONTENIDO, PDA,
   inicio/desarrollo/cierre, libreta, libros, evaluación formativa e instrumento, ajustes razonables y la tarea del día.
   Todo se queda en el dispositivo: nada de este archivo se manda a la IA. */
(function (WD) {
  'use strict';
  const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const campoDe = (t) => { const n = WD.norm(t); return n.startsWith('lenguaje') ? WD.CAMPOS[0] : n.startsWith('saberes') ? WD.CAMPOS[1] : n.startsWith('etica') ? WD.CAMPOS[2] : n.includes('humano') ? WD.CAMPOS[3] : null; };
  const hh = (h) => h.padStart(5, '0');
  const limpia = (t) => String(t || '').replace(/\s+/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();
  const ETQ = [['sesion y fases', 'sesionFases'], ['contenido', 'contenido'], ['proceso de desarrollo', 'pda'], ['la guia del maestro', 'guia'], ['producto del proyecto', 'producto'], ['tema de la libreta', 'temaLibreta']];
  const SECC = [['Inicio:', 'inicio'], ['Desarrollo:', 'desarrollo'], ['Cierre:', 'cierre'], ['En la libreta:', 'libreta'], ['Actividades fuera de la libreta:', 'fuera'], ['Libros:', 'libros'], ['Evaluación formativa:', 'evaluacion'], ['Ajustes razonables:', 'ajustes']];
  const HDR = /^(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})\s*·\s*(.+?)\s*·\s*(P\d+)\s*·\s*(.+)$/;

  // ¿Es este formato? («Planeación didáctica del día» + «Proceso de desarrollo de aprendizaje»)
  WD.esPlanDia = (filas) => { const t = filas.flat().map((r) => r.txt).join('\n'); return /Planeaci[oó]n did[aá]ctica del d[ií]a/i.test(t) && /Proceso de desarrollo de/i.test(t) && /Sesi[oó]n y fases/i.test(t); };

  WD.sesionesDePlanDia = (paginas) => {
    const ses = []; let fecha = null, cur = null, modo = null, campoT = null, secc = null, tareaDia = null;
    const cerrar = () => { cur = null; modo = null; campoT = null; secc = null; };
    paginas.flat().forEach((r) => {
      const t = r.txt; const izq = r.ch[0] && r.ch[0].x < 70 ? r.ch[0].s : '';
      const md = t.match(/Planeaci[oó]n did[aá]ctica del d[ií]a.*?(\d{1,2}) de ([a-záéíóú]+) de (\d{4})/i);
      if (md && MESES[WD.norm(md[2])]) { fecha = `${md[3]}-${WD.pad(MESES[WD.norm(md[2])])}-${WD.pad(Number(md[1]))}`; cerrar(); tareaDia = null; return; }
      if (!fecha) return;
      if (/^Esc\. Prim\.|^Agenda del d[ií]a$/i.test(t)) { cerrar(); modo = 'fuera'; return; }
      if (/^Lectoescritura y problema razonado|^Exploradores matem/i.test(izq)) { cerrar(); modo = 'fuera'; return; }
      if (/^Cierre del d[ií]a y tarea/i.test(t)) { cerrar(); modo = 'tarea'; tareaDia = { fecha, txt: [] }; ses.filter((s) => s.fecha === fecha).forEach((s) => { s._tarea = tareaDia; }); return; }
      const h = izq && t.match(HDR); const campo = h && campoDe(h[3]);
      if (h && campo) {
        cerrar(); modo = 'tabla';
        cur = { id: WD.uid(), fecha, hora: hh(h[1]), horaFin: hh(h[2]), campo, numero: h[4], proyecto: limpia(h[5]).replace(/^«|»$/g, ''), _tit: [h[5]], c: {}, s: {} };
        ses.push(cur); return;
      }
      if (modo === 'tarea') { if (t) tareaDia.txt.push(t); return; }
      if (!cur) return;
      if (modo === 'tabla') {
        if (/^Secuencia did[aá]ctica/i.test(t)) { modo = 'secuencia'; campoT = null; return; }
        const etq = izq && ETQ.find(([k]) => WD.norm(izq).startsWith(k));
        if (etq) { campoT = etq[1]; const v = r.ch.filter((c) => c.x >= 150).map((c) => c.s).join(' '); cur.c[campoT] = [v]; return; }
        if (!campoT) { if (izq) cur._tit.push(izq); return; } // el título largo sigue en el renglón de abajo
        const v = r.ch.filter((c) => c.x >= 150).map((c) => c.s).join(' '); if (v) cur.c[campoT].push(v); return;
      }
      if (modo === 'secuencia') {
        const sc = SECC.find(([k]) => t.startsWith(k));
        if (sc) { secc = sc[1]; const v = t.slice(sc[0].length).trim(); cur.s[secc] = v ? [v] : []; return; }
        if (secc) cur.s[secc].push(t);
      }
    });
    // Arma cada sesión con los campos que usa la app
    const pdaPrev = {}; // «P1 (continúa)» → el texto del P1 de la sesión anterior del mismo proyecto
    const out = ses.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).map((x) => {
      const g = (k) => limpia((x.c[k] || []).join(' ')); const q = (k) => (x.s[k] || []).map((l) => l.trim()).filter(Boolean);
      const sf = g('sesionFases').match(/^(\d+)\s*de\s*(\d+)\s*·?\s*(.*)$/);
      // Contenido: a veces trae dos («Pensamiento científico: … *Pensamiento matemático: …»)
      const contenidos = g('contenido').split(/\s*\*\s*/).map((c) => c.replace(/^(Pensamiento (cient[ií]fico|matem[aá]tico)|Lenguajes?|Ética[^:]{0,40}|De lo humano[^:]{0,40})\s*:\s*/i, '').trim()).filter((c) => c.length > 6);
      const kP = x.campo + '|' + x.numero; let pdas = [];
      const pt = g('pda');
      if (/^P\d+\s*\(contin[uú]a\)/i.test(pt) || !pt) pdas = pdaPrev[kP] || [];
      else { pdas = pt.split(/\s+(?=P\d+\.\s)/).map((p) => p.trim()).filter(Boolean); pdaPrev[kP] = pdas; }
      const ev = limpia(q('evaluacion').join(' ')); const mi = ev.match(/Instrumento\s*:\s*(.+)$/i);
      const inst = mi ? mi[1].trim() : ''; const ni = WD.norm(inst);
      const titulo = limpia(x._tit.join(' '));
      const tarea = x._tarea ? limpia(x._tarea.txt.join(' ')) : '';
      return {
        id: x.id, fecha: x.fecha, hora: x.hora, horaFin: x.horaFin, campo: x.campo, numero: x.numero,
        proyecto: titulo.replace(/^«|»$/g, ''), titulo: `${x.numero} · ${titulo.replace(/^«|»$/g, '')}`,
        sesionN: sf ? `${sf[1]}/${sf[2]}` : '', faseProyecto: sf ? sf[3] : g('sesionFases'),
        contenido: contenidos[0] || g('contenido'), contenidos, pda: (pdas[0] || '').match(/^P\d+/)?.[0] || '', pdaTexto: pdas.map((p) => p.replace(/^(P\d+)\.\s*/, '$1: ')),
        paginas: [g('guia'), q('libros').join(' · ')].filter(Boolean).join(' · '), producto: g('producto'), temaLibreta: g('temaLibreta'),
        inicio: q('inicio').join(' '), desarrollo: q('desarrollo').join('\n').replace(/\n(?!•)/g, ' ').replace(/•\s*/g, '- '), cierre: q('cierre').join(' '),
        recursos: [q('libreta').length ? 'En la libreta: ' + q('libreta').join('; ') : '', q('fuera').length ? 'Fuera de la libreta: ' + limpia(q('fuera').join(' ')) : ''].filter(Boolean).join('\n'),
        evidencias: limpia(ev.replace(/Instrumento\s*:.*$/i, '')), instrumentoNombre: inst,
        instrumento: ni.includes('rubrica') ? 'rubrica' : ni.includes('escala') ? 'escala' : 'cotejo',
        ajustes: limpia(q('ajustes').join(' ')), tarea, criterios: [], detalle: true, dePlanDia: true,
      };
    });
    return out;
  };

  // Un solo paso para cualquier PDF que se lee sin IA: planeación del día o libreta modelo
  WD.leerPDFsinIA = async (file, avance) => {
    const filas = await WD.pdfFilas(file, 2000, avance);
    // además se guarda completo como guía (para abrir las páginas de cada día)
    let guia = null; try { guia = WD.guardarGuia ? await WD.guardarGuia(file, filas) : null; } catch (e) { console.warn('Guía no guardada', e); }
    const planes = WD.esPlanDia(filas) ? planDia(filas, file) : WD.planDeLibreta ? WD.planDeLibreta(filas.map((pg) => pg.map((r) => r.txt)), file) : null;
    const out = planes || []; out.guia = guia; return out;
  };
  WD.leerPlanDiaPDF = async (file, avance) => { const filas = await WD.pdfFilas(file, 400, avance); return WD.esPlanDia(filas) ? planDia(filas, file) : null; };
  const planDia = (filas, file) => {
    const ses = WD.sesionesDePlanDia(filas); if (!ses.length) return null;
    // El periodo va del primer al último día del archivo (aunque los últimos sean de repaso o examen)
    const dias = []; filas.flat().forEach((r) => { const m = r.txt.match(/Planeaci[oó]n did[aá]ctica del d[ií]a.*?(\d{1,2}) de ([a-záéíóú]+) de (\d{4})/i); if (m && MESES[WD.norm(m[2])]) dias.push(`${m[3]}-${WD.pad(MESES[WD.norm(m[2])])}-${WD.pad(Number(m[1]))}`); });
    const fs = (dias.length ? dias : ses.map((s) => s.fecha)).sort(); const corta = (f) => WD.parseISO(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
    const tri = (filas.flat().map((r) => r.txt).join(' ').match(/Trimestre\s*(\d)/i) || [])[1];
    return [{ id: WD.uid(), nombre: `Planeación${tri ? ' · Trimestre ' + tri : ''}`, periodo: `Del ${corta(fs[0])} al ${corta(fs[fs.length - 1])}`, desde: fs[0], hasta: fs[fs.length - 1], archivo: file.name, subida: Date.now(), sesiones: ses, origen: 'plandia' }];
  };
})(window.WD);
