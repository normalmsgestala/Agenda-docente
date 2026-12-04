/* Web Docente · Lee sin IA los PDF «Libreta modelo» (mes completo o por día): de cada página toma la fecha,
   el campo formativo, el CONTENIDO y el proyecto (P1 · Título). Con eso Evaluación muestra los PDA a calificar. */
(function (WD) {
  'use strict';
  const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const campoDe = (t) => { const n = WD.norm(t); return WD.CAMPOS.find((c) => n.startsWith(WD.norm(c).slice(0, 8))) || (n.includes('humano') ? WD.CAMPOS[3] : n.includes('etica') ? WD.CAMPOS[2] : n.includes('saberes') ? WD.CAMPOS[1] : n.includes('lenguaje') ? WD.CAMPOS[0] : null); };
  // ¿El texto tiene el formato de libreta? (Campo formativo / Contenido / Título)
  WD.esLibreta = (paginas) => { const t = paginas.flat().join('\n'); return /Campo formativo:/i.test(t) && /Contenido:/i.test(t) && /T[ií]tulo:/i.test(t); };
  WD.sesionesDeLibreta = (paginas) => {
    const ses = []; let fecha = null;
    paginas.forEach((L) => {
      for (let i = 0; i < L.length; i++) {
        const m = L[i].match(/(\d{1,2}) de ([a-záéíóú]+) de (\d{4})/i); if (m && MESES[WD.norm(m[2])]) fecha = `${m[3]}-${String(MESES[WD.norm(m[2])]).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
        const c = L[i].match(/Campo formativo:\s*(.+)$/i); if (!c) continue;
        let j = i + 1; while (j < L.length && !/^Contenido:/i.test(L[j])) j++; if (j >= L.length) continue;
        let co = L[j].replace(/^Contenido:\s*/i, ''); j++;
        while (j < L.length && !/^T[ií]tulo:/i.test(L[j]) && !/Campo formativo:/i.test(L[j])) { co += ' ' + L[j]; j++; }
        const t = (L[j] || '').match(/(P\d+)\s*·\s*(.+?)[”"]?\s*$/);
        const campo = campoDe(c[1]); if (!campo || !fecha) continue;
        co = co.replace(/\s+/g, ' ').trim();
        if (/^repaso/i.test(co)) continue; // repaso y examen del trimestre: no es un contenido nuevo
        const prev = ses.find((s) => s.fecha === fecha && s.campo === campo && s.contenido === co); if (prev) continue;
        ses.push({ id: WD.uid(), fecha, campo, contenido: co, proyecto: t ? t[2].trim() : '', numero: t ? t[1] : '', titulo: t ? `${t[1]} · ${t[2].trim()}` : co.slice(0, 60), pdaTexto: [], criterios: [], detalle: false, deLibreta: true });
      }
    });
    // número de sesión dentro de cada proyecto (S1 de 6…)
    const porP = {}; ses.forEach((s) => { const k = s.campo + '|' + (s.numero || s.contenido); (porP[k] = porP[k] || []).push(s); });
    Object.values(porP).forEach((xs) => xs.sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach((s, i) => { s.sesionN = `${i + 1}/${xs.length}`; }));
    return ses.sort((a, b) => a.fecha.localeCompare(b.fecha) || WD.CAMPOS.indexOf(a.campo) - WD.CAMPOS.indexOf(b.campo));
  };
  WD.leerLibretaPDF = async (file) => WD.planDeLibreta(await WD.pdfRenglones(file), file);
  WD.planDeLibreta = (pags, file) => {
    if (!WD.esLibreta(pags)) return null;
    const ses = WD.sesionesDeLibreta(pags); if (!ses.length) return null;
    const fs = ses.map((s) => s.fecha); const corta = (f) => WD.parseISO(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
    const nombre = (file.name.replace(/\.pdf$/i, '').replace(/libreta modelo\s*-\s*/i, '').replace(/\(mes completo\)/i, '').trim()) || 'Planeación';
    return [{ id: WD.uid(), nombre: `Planeación · ${nombre}`, periodo: `Del ${corta(fs[0])} al ${corta(fs[fs.length - 1])}`, archivo: file.name, subida: Date.now(), sesiones: ses, origen: 'libreta' }];
  };
})(window.WD);
