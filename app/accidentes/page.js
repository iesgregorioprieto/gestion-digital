'use client';

/**
 * ACCIDENTES DE TRABAJO · ¿QUÉ HAGO? — petición #269 de María Luz Navas (PRL)
 *
 * Pieza 1 del módulo: infografía para que el profesorado sepa qué hacer
 * ante un accidente, según quién se haya accidentado. No guarda nada y se
 * puede imprimir como cartel para los talleres (botón «Imprimir cartel»).
 *
 * Fuentes:
 *   · Preguntas frecuentes de la Consejería (marzo 2024): MUFACE para
 *     funcionarios de carrera y en prácticas; Solimat para interinos y
 *     personal laboral; comunicación en ACÉRCATE (72 h leves e incidentes,
 *     inmediato los graves).
 *   · Protocolo Solimat–JCCM alumnado en prácticas formativas (rev. sept. 2026)
 *     y su Anexo I (semáforo de gravedad).
 *
 * Los teléfonos y centros están arriba, en constantes, para cambiarlos sin
 * tocar el resto de la página.
 */

const AZUL = '#1e3a5f';

const CENTRO = {
  nombre: 'IES Gregorio Prieto',
  direccion: 'Avda. de los Estudiantes, s/n · Valdepeñas',
};

const TELEFONOS = [
  { num: '112', tel: '112', txt: 'Emergencias', nota: 'Inconsciente, grave o en shock' },
  { num: '900 111 072', tel: '900111072', txt: 'Solimat 24 h (gratuito)', nota: 'Dónde ir, traslado urgente, dudas médicas' },
  { num: '+34 925 72 72 72', tel: '+34925727272', txt: 'Solimat desde el extranjero', nota: 'Alumnado de prácticas fuera de España' },
  { num: '926 271 131', tel: '926271131', txt: 'Solimat Ciudad Real', nota: 'C/ Alfonso Eanes, 3 · Ciudad Real' },
];

// Centro concertado de Solimat más cercano, según el listado del centro.
// Pendiente de confirmar por PRL con la red asistencial actual de Solimat.
const SOLIMAT_CERCANO = {
  nombre: 'Clínica Capio Valdepeñas',
  direccion: 'C/ Esperanza, 3 · Valdepeñas',
  tel: '926 34 77 97',
  horario: 'L-V de 8:00 a 15:00 y de 17:00 a 20:00',
};
const RED_SOLIMAT = 'https://www.solimat.com/red-centros.html';

const SEMAFORO = [
  {
    color: '#15803d', bg: '#f0fdf4', borde: '#86efac', icono: '🩹',
    titulo: 'Leve',
    sub: 'Consciente · no necesita médico',
    pasos: ['Cúralo con el botiquín.', 'Avisa a tu superior o al equipo directivo.'],
  },
  {
    color: '#c2410c', bg: '#fff7ed', borde: '#fdba74', icono: '🏥',
    titulo: 'Necesita médico',
    sub: 'Consciente · necesita asistencia',
    pasos: ['Mira abajo adónde va según quién sea.', 'Si es de Solimat y dudas adónde ir: 900 111 072.'],
  },
  {
    color: '#b91c1c', bg: '#fef2f2', borde: '#fca5a5', icono: '🚑',
    titulo: 'Grave',
    sub: 'Inconsciente · grave · en shock',
    pasos: ['Llama al 112.', 'Di el lugar: ' + CENTRO.nombre + ', ' + CENTRO.direccion + '.', 'Explica lo ocurrido y sigue sus indicaciones.', 'No hace falta volante.'],
  },
];

const CASOS = [
  {
    id: 'muface',
    color: '#4338ca', bg: '#eef2ff', borde: '#a5b4fc', icono: '👩‍🏫',
    quien: 'Profesor funcionario de carrera o en prácticas',
    regimen: 'MUFACE',
    donde: 'Al centro de su entidad de MUFACE (su aseguradora o el sistema público, el que eligiera).',
    nunca: 'Nunca a Solimat.',
    lleva: 'Su tarjeta de MUFACE. Que le den el informe de urgencias y lo guarde.',
    avisa: 'A María Luz (PRL), con los datos del accidente.',
  },
  {
    id: 'solimat',
    color: '#0f766e', bg: '#f0fdfa', borde: '#5eead4', icono: '🧑‍🏫',
    quien: 'Profesor interino o personal laboral',
    regimen: 'Solimat',
    donde: 'Al centro de Solimat más cercano.',
    lleva: 'El volante de asistencia firmado y sellado (Secretaría o equipo directivo). Si es urgente, que vaya sin volante: se arregla después.',
    avisa: 'A María Luz (PRL), con los datos del accidente.',
  },
  {
    id: 'dual',
    color: '#1d4ed8', bg: '#eff6ff', borde: '#93c5fd', icono: '🧑‍🔧',
    quien: 'Alumno en formación dual o prácticas en empresa',
    regimen: 'Solimat, siempre',
    donde: 'Al centro de Solimat más cercano a la empresa.',
    lleva: 'El volante de asistencia del centro, firmado y sellado.',
    avisa: 'La empresa avisa enseguida al tutor del centro, y el tutor a Secretaría para tramitar el parte Delt@.',
  },
  {
    id: 'contrato',
    color: '#57534e', bg: '#fafaf9', borde: '#d6d3d1', icono: '📝',
    quien: 'Alumno con contrato de formación (régimen intensivo)',
    regimen: 'Mutua de su empresa',
    donde: 'Le atiende la mutua de la empresa que le ha contratado.',
    lleva: 'El centro no da volante.',
    avisa: 'Al tutor del centro, para que esté al tanto.',
  },
];

function Fila({ etiqueta, children }) {
  return (
    <div style={{ display:'grid', gridTemplateColumns:'72px 1fr', gap:8, fontSize:14.5, lineHeight:1.4 }}>
      <div style={{ fontWeight:800, color:'#475569', fontSize:12.5, textTransform:'uppercase', letterSpacing:0.4, paddingTop:2 }}>{etiqueta}</div>
      <div style={{ color:'#0f172a' }}>{children}</div>
    </div>
  );
}

function Titulo({ n, children }) {
  return (
    <h2 style={{ display:'flex', alignItems:'center', gap:10, fontSize:18, color:AZUL, margin:'4px 0 0' }}>
      <span style={{ display:'grid', placeItems:'center', width:28, height:28, borderRadius:'50%',
                     backgroundColor:AZUL, color:'white', fontSize:15, flex:'none' }}>{n}</span>
      {children}
    </h2>
  );
}

export default function AccidentesQueHacer() {
  return (
    <div className="acc-pagina" style={{ minHeight:'100vh', backgroundColor:'#f1f5f9', padding:'16px 16px 40px' }}>
      <style>{`
        .acc-rejilla3 { display:grid; gap:10px; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); }
        .acc-rejilla2 { display:grid; gap:12px; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); }
        @media print {
          @page { size: A4; margin: 10mm; }
          .acc-noimprimir { display:none !important; }
          .acc-pagina { background:white !important; padding:0 !important; min-height:0 !important; }
          .acc-rejilla3 { grid-template-columns:repeat(3, 1fr); }
          .acc-rejilla2 { grid-template-columns:repeat(2, 1fr); }
          .acc-tarjeta { break-inside: avoid; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div style={{ maxWidth:900, margin:'0 auto', display:'grid', gap:16 }}>
        <div className="acc-noimprimir" style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:8 }}>
          <button onClick={() => (window.history.length > 1 ? window.history.back() : (window.location.href = '/profesor'))}
                  style={{ background:'none', border:'none', color:AZUL, fontWeight:700, fontSize:14, padding:0, cursor:'pointer' }}>
            ← Volver
          </button>
          <button onClick={() => window.print()}
                  style={{ backgroundColor:'white', border:`1px solid ${AZUL}`, color:AZUL, fontWeight:700, fontSize:14,
                           padding:'8px 14px', borderRadius:8, cursor:'pointer' }}>
            🖨️ Imprimir cartel
          </button>
        </div>

        <header>
          <div style={{ fontSize:13, fontWeight:800, color:'#64748b', textTransform:'uppercase', letterSpacing:0.6 }}>
            {CENTRO.nombre} · Prevención de riesgos laborales
          </div>
          <h1 style={{ fontSize:26, color:AZUL, margin:'4px 0 2px', lineHeight:1.15 }}>Accidente de trabajo: ¿qué hago?</h1>
          <p style={{ color:'#475569', margin:0, fontSize:15 }}>
            Primero mira cómo está la persona. Después, quién es: de eso depende adónde va.
          </p>
        </header>

        <a href="tel:112" style={{ textDecoration:'none', display:'flex', alignItems:'center', gap:14, backgroundColor:'#b91c1c',
                                   color:'white', borderRadius:12, padding:'12px 16px' }}>
          <span style={{ fontSize:34, fontWeight:900, letterSpacing:1 }}>112</span>
          <span style={{ fontSize:15, lineHeight:1.35 }}>
            <strong>Urgencia vital:</strong> llama sin esperar y sin volante. Se puede ir a las urgencias
            del SESCAM (Hospital de Valdepeñas, en la misma avenida que el instituto).
          </span>
        </a>

        <Titulo n={1}>¿Cómo está?</Titulo>
        <div className="acc-rejilla3">
          {SEMAFORO.map(s => (
            <div key={s.titulo} className="acc-tarjeta"
                 style={{ backgroundColor:s.bg, border:`2px solid ${s.borde}`, borderTop:`8px solid ${s.color}`, borderRadius:12, padding:14 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <span style={{ fontSize:26 }} aria-hidden="true">{s.icono}</span>
                <div>
                  <div style={{ fontSize:18, fontWeight:900, color:s.color }}>{s.titulo}</div>
                  <div style={{ fontSize:13, color:'#475569' }}>{s.sub}</div>
                </div>
              </div>
              <ul style={{ margin:'10px 0 0', paddingLeft:18, fontSize:14.5, lineHeight:1.45, color:'#0f172a' }}>
                {s.pasos.map(p => <li key={p}>{p}</li>)}
              </ul>
            </div>
          ))}
        </div>

        <Titulo n={2}>¿Quién se ha accidentado?</Titulo>
        <div className="acc-rejilla2">
          {CASOS.map(c => (
            <div key={c.id} className="acc-tarjeta"
                 style={{ backgroundColor:'white', border:`2px solid ${c.borde}`, borderRadius:12, overflow:'hidden' }}>
              <div style={{ backgroundColor:c.bg, borderBottom:`2px solid ${c.borde}`, padding:'10px 14px',
                            display:'flex', alignItems:'center', gap:10 }}>
                <span style={{ fontSize:28 }} aria-hidden="true">{c.icono}</span>
                <div style={{ minWidth:0 }}>
                  <div style={{ fontSize:16, fontWeight:800, color:'#0f172a', lineHeight:1.25 }}>{c.quien}</div>
                  <div style={{ display:'inline-block', marginTop:4, fontSize:12.5, fontWeight:800, color:'white',
                                backgroundColor:c.color, borderRadius:999, padding:'2px 10px' }}>{c.regimen}</div>
                </div>
              </div>
              <div style={{ padding:14, display:'grid', gap:8 }}>
                <Fila etiqueta="Va">
                  {c.donde}{c.nunca && <> <strong style={{ color:'#b91c1c' }}>{c.nunca}</strong></>}
                </Fila>
                <Fila etiqueta="Lleva">{c.lleva}</Fila>
                <Fila etiqueta="Avisa">{c.avisa}</Fila>
              </div>
            </div>
          ))}
        </div>

        <div className="acc-tarjeta" style={{ backgroundColor:'#fffbeb', border:'1px solid #fcd34d', borderRadius:12,
                                              padding:'12px 14px', fontSize:14.5, lineHeight:1.45, color:'#78350f' }}>
          <strong>Avísalo pronto, aunque no haya lesión.</strong> Los incidentes (un susto sin daño) también se comunican
          a PRL. Los leves, en 72 horas; los graves, muy graves o con más de 4 afectados, de inmediato.
        </div>

        <Titulo n={3}>Teléfonos y centros</Titulo>
        <div className="acc-rejilla2">
          <div className="acc-tarjeta" style={{ backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:14, display:'grid', gap:10 }}>
            {TELEFONOS.map(t => (
              <a key={t.num} href={`tel:${t.tel}`} style={{ textDecoration:'none', display:'grid', gridTemplateColumns:'150px 1fr', gap:8, alignItems:'baseline' }}>
                <span style={{ fontSize:17, fontWeight:900, color:AZUL, whiteSpace:'nowrap' }}>{t.num}</span>
                <span style={{ fontSize:14, color:'#0f172a', lineHeight:1.35 }}>
                  <strong>{t.txt}</strong><br /><span style={{ color:'#64748b' }}>{t.nota}</span>
                </span>
              </a>
            ))}
          </div>
          <div className="acc-tarjeta" style={{ backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:14, fontSize:14.5, lineHeight:1.45 }}>
            <div style={{ fontSize:12.5, fontWeight:800, color:'#64748b', textTransform:'uppercase', letterSpacing:0.4 }}>
              Solimat en Valdepeñas
            </div>
            <div style={{ fontSize:16, fontWeight:800, color:'#0f172a', marginTop:4 }}>{SOLIMAT_CERCANO.nombre}</div>
            <div>{SOLIMAT_CERCANO.direccion}</div>
            <div>Tel. {SOLIMAT_CERCANO.tel}</div>
            <div style={{ color:'#64748b' }}>{SOLIMAT_CERCANO.horario}</div>
            <p style={{ margin:'10px 0 0', color:'#475569' }}>
              Fuera de ese horario, o si estás en otra localidad, llama al <strong>900 111 072</strong> y te dicen
              cuál es el más cercano. También valen los centros de FREMAP por convenio con Solimat.
            </p>
            <a className="acc-noimprimir" href={RED_SOLIMAT} target="_blank" rel="noopener noreferrer"
               style={{ display:'inline-block', marginTop:8, color:AZUL, fontWeight:700 }}>
              Ver la red de centros de Solimat →
            </a>
          </div>
        </div>

        <p style={{ color:'#94a3b8', fontSize:12.5, margin:0 }}>
          Según las preguntas frecuentes de la Consejería de Educación (marzo 2024) y el protocolo Solimat–JCCM
          de alumnado en prácticas formativas (rev. septiembre 2026).
        </p>
      </div>
    </div>
  );
}
