'use client';

/**
 * DOCUMENTOS PARA LOS TUTORES DE FORMACIÓN DUAL
 * Volante de asistencia (firmado y sellado, para dejarlo impreso en la
 * empresa) y protocolo de Solimat. Se sirven con sesión desde
 * /api/accidentes/documento, nunca desde /public.
 */

const AZUL = '#1d4ed8';

export const URL_VOLANTE_DUAL = '/api/accidentes/documento?d=volante';
export const URL_PROTOCOLO_DUAL = '/api/accidentes/documento?d=protocolo';

export const estiloDescarga = {
  display:'inline-flex', alignItems:'center', gap:6, padding:'10px 14px', borderRadius:10, fontWeight:800, fontSize:14.5,
  textDecoration:'none', border:`2px solid ${AZUL}`, backgroundColor:'white', color:AZUL,
};

export default function DocumentosDual() {
  return (
    <div className="acc-noimprimir" style={{ backgroundColor:'#eff6ff', border:'2px solid #93c5fd', borderRadius:12, padding:'14px 16px', display:'grid', gap:10 }}>
      <div style={{ display:'flex', alignItems:'center', gap:10 }}>
        <span style={{ fontSize:28 }} aria-hidden="true">🧑‍🔧</span>
        <div>
          <div style={{ fontSize:16.5, fontWeight:900, color:'#1e3a8a' }}>Para los tutores de formación dual</div>
          <div style={{ fontSize:13.5, color:'#334155' }}>Imprime el volante y déjalo en cada empresa, junto con el protocolo si lo necesitan.</div>
        </div>
      </div>
      <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
        <a href={URL_VOLANTE_DUAL} style={estiloDescarga}>📄 Volante de asistencia a Solimat</a>
        <a href={URL_PROTOCOLO_DUAL} style={estiloDescarga}>📘 Protocolo de Solimat: qué hacer si se accidenta un alumno</a>
      </div>
      <div style={{ fontSize:13.5, color:'#1e3a8a', lineHeight:1.45 }}>
        <strong>Si un alumno se accidenta:</strong> la empresa te avisa a ti y tú se lo comunicas a Secretaría,
        que tramita el parte Delt@. Sin ese parte, Solimat no cubre los gastos.
      </div>
    </div>
  );
}
