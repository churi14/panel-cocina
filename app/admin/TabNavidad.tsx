"use client";
import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Gift, Upload, Trash2, Printer } from 'lucide-react';

// ─────────────────────────────────────────────────────────────────────────────
// Navidad: duendes personalizables. Se suben las fotos de los empleados, cada cara se acomoda
// dentro de un duende (4 modelos dibujados acá en SVG) y se arma una hoja A4 lista para imprimir.
// Las fotos quedan guardadas solo en este navegador (localStorage).
// ─────────────────────────────────────────────────────────────────────────────

type Modelo = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16;
type Persona = { id: string; nombre: string; foto: string; modelo: Modelo; zoom: number; ox: number; oy: number; imprimir: boolean; escala?: number; rot?: number };
type EscenaItem = { id: string; escena: number; caras: (string | null)[]; aj?: Partial<Aj>[]; escala?: number; imprimir: boolean };
/** Ajustes de una cara dentro de una escena (independientes de los del duende suelto): tamaño y lugar del óvalo, y zoom, posición y giro de la foto. */
type Aj = { tam: number; dx: number; dy: number; zoom: number; ox: number; oy: number; rot: number };
const AJ0: Aj = { tam: 1, dx: 0, dy: 0, zoom: 1, ox: 0, oy: 0, rot: 0 };
type Item = { key: string; nombre: string; escala?: number; persona?: Persona; escena?: EscenaItem };

const MODELOS: { id: Modelo; nombre: string }[] = [
  { id: 1, nombre: 'Clásico' }, { id: 2, nombre: 'Con regalos' }, { id: 3, nombre: 'Brazos arriba' }, { id: 4, nombre: 'Con falda' },
  { id: 5, nombre: 'Con short' }, { id: 6, nombre: 'Orejón' },
  { id: 7, nombre: 'Papá Noel con regalo' },
  { id: 8, nombre: 'Galletita' },
  { id: 9, nombre: 'Papá Noel saludando' },
  { id: 10, nombre: 'Mamá Noel saludando' },
  { id: 11, nombre: 'Niño Noel' },
  { id: 12, nombre: 'Mamá Noel de delantal' },
  { id: 13, nombre: 'Grinch' },
  { id: 14, nombre: 'Grinchita' },
  { id: 15, nombre: 'Grinch peludo' },
  { id: 16, nombre: 'Grinch con suéter' },
];

/** Modelos hechos con una imagen: la foto se pone como un óvalo sobre la cara dibujada (medidas en píxeles de la imagen). */
const IMAGENES: Record<number, { src: string; w: number; h: number; cx: number; cy: number; rx: number; ry: number }> = {
  5: { src: '/duendes/duende-5.jpg', w: 800, h: 1194, cx: 349, cy: 406, rx: 160, ry: 122 },
  6: { src: '/duendes/duende-6.jpg', w: 800, h: 1217, cx: 381, cy: 375, rx: 152, ry: 128 },
  7: { src: '/duendes/duende-7.png', w: 510, h: 784, cx: 272, cy: 214, rx: 93, ry: 95 },
  8: { src: '/duendes/duende-8.png', w: 584, h: 858, cx: 295, cy: 346, rx: 113, ry: 112 },
  9: { src: '/duendes/duende-9.png', w: 257, h: 390, cx: 123, cy: 137, rx: 61, ry: 60 },
  10: { src: '/duendes/duende-10.png', w: 308, h: 512, cx: 95, cy: 272, rx: 61, ry: 61 },
  11: { src: '/duendes/duende-11.png', w: 283, h: 545, cx: 141, cy: 153, rx: 56, ry: 56 },
  12: { src: '/duendes/duende-12.png', w: 293, h: 534, cx: 139, cy: 160, rx: 61, ry: 61 },
  13: { src: '/duendes/duende-13.png', w: 399, h: 867, cx: 218, cy: 222, rx: 70, ry: 60 },
  14: { src: '/duendes/duende-14.png', w: 232, h: 427, cx: 123, cy: 129, rx: 43, ry: 41 },
  15: { src: '/duendes/duende-15.png', w: 172, h: 476, cx: 83, cy: 112, rx: 34, ry: 27 },
  16: { src: '/duendes/duende-16.png', w: 309, h: 626, cx: 162, cy: 146, rx: 58, ry: 58 },
};
/** Escenas con varios duendes: la imagen base (sin gorros sueltos), el óvalo de cada cara y, si hace falta, el gorro que va por encima de la foto. */
type SlotEscena = { cx: number; cy: number; rx: number; ry: number; hat?: { src: string; x: number; y: number; w: number; h: number } };
const ESCENAS: { id: number; nombre: string; src: string; w: number; h: number; slots: SlotEscena[] }[] = [
  { id: 71, nombre: 'Cargado en brazos', src: '/duendes/escenas/escena-71.png', w: 444, h: 764, slots: [{"cx":178,"cy":238,"rx":42,"ry":48,"hat":{"src":"/duendes/escenas/escena-71-gorro-0.png","x":53,"y":92,"w":215,"h":155}},{"cx":345,"cy":296,"rx":40,"ry":46,"hat":{"src":"/duendes/escenas/escena-71-gorro-1.png","x":262,"y":178,"w":179,"h":130}}] },
  { id: 72, nombre: 'Cuatro duendes', src: '/duendes/escenas/escena-72.png', w: 541, h: 927, slots: [{"cx":148,"cy":135,"rx":58,"ry":55},{"cx":348,"cy":205,"rx":48,"ry":58},{"cx":112,"cy":537,"rx":48,"ry":52},{"cx":368,"cy":563,"rx":52,"ry":52}] },
  { id: 73, nombre: 'Con regalo', src: '/duendes/escenas/escena-73.png', w: 587, h: 725, slots: [{"cx":125,"cy":332,"rx":44,"ry":48,"hat":{"src":"/duendes/escenas/escena-73-gorro-0.png","x":40,"y":210,"w":170,"h":125}},{"cx":487,"cy":340,"rx":44,"ry":48,"hat":{"src":"/duendes/escenas/escena-73-gorro-1.png","x":390,"y":218,"w":192,"h":125}}] },
  { id: 74, nombre: 'En la escalera', src: '/duendes/escenas/escena-74.png', w: 466, h: 674, slots: [{"cx":125,"cy":152,"rx":38,"ry":42,"hat":{"src":"/duendes/escenas/escena-74-gorro-0.png","x":40,"y":56,"w":145,"h":98}},{"cx":358,"cy":365,"rx":36,"ry":40,"hat":{"src":"/duendes/escenas/escena-74-gorro-1.png","x":300,"y":264,"w":152,"h":105}}] },
  { id: 75, nombre: 'Abriendo regalos', src: '/duendes/escenas/escena-75.png', w: 388, h: 422, slots: [{"cx":96,"cy":118,"rx":34,"ry":38,"hat":{"src":"/duendes/escenas/escena-73-gorro-0.png","x":30,"y":38,"w":94,"h":69}},{"cx":306,"cy":204,"rx":32,"ry":36,"hat":{"src":"/duendes/escenas/escena-73-gorro-1.png","x":250,"y":128,"w":96,"h":63}}] },
  { id: 76, nombre: 'Con el arbolito', src: '/duendes/escenas/escena-76.png', w: 390, h: 421, slots: [{"cx":66,"cy":160,"rx":33,"ry":37,"hat":{"src":"/duendes/escenas/escena-73-gorro-0.png","x":0,"y":80,"w":85,"h":63}},{"cx":306,"cy":207,"rx":31,"ry":35,"hat":{"src":"/duendes/escenas/escena-73-gorro-1.png","x":250,"y":130,"w":96,"h":63}}] },
];
const PIEL = '#f6d3b3', SOMBRA = '#e3b08a', VERDE = '#2fa84f', VERDE_OSC = '#2e7d3a', ROJO = '#e53935', ORO = '#ffd93b', MARRON = '#5a3a22';
const LS = 'navidad_duendes';
const LS_EST = 'navidad_estilo';

/** Cómo se mezcla la foto con el cuerpo del duende (se aplica a todas las caras). */
type Estilo = { suave: number; contorno: boolean; brillo: number; contraste: number; saturacion: number; tinte: number };
const ESTILO0: Estilo = { suave: 0.2, contorno: false, brillo: 1, contraste: 1, saturacion: 1, tinte: 0.15 };
const EstiloCtx = createContext<Estilo>(ESTILO0);
const filtroFoto = (e: Estilo) => `brightness(${e.brillo}) contrast(${e.contraste}) saturate(${e.saturacion})`;
/** Máscara ovalada con el borde difuminado: en vez de recortar la foto de golpe, se va desvaneciendo hacia afuera. */
function MascaraCara({ id, cx, cy, rx, ry, suave }: { id: string; cx: number; cy: number; rx: number; ry: number; suave: number }) {
  const ini = Math.max(0, Math.min(0.98, 1 - suave));
  return (
    <>
      <radialGradient id={`${id}g`} cx="0.5" cy="0.5" r="0.5">
        <stop offset={ini} stopColor="#fff" stopOpacity="1" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
      <mask id={id} maskUnits="userSpaceOnUse" x={cx - rx * 1.3} y={cy - ry * 1.3} width={rx * 2.6} height={ry * 2.6}>
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={suave > 0 ? `url(#${id}g)` : '#fff'} />
      </mask>
    </>
  );
}

const LS_ESC = 'navidad_escenas';
const nuevoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));

const PALETA: Record<1 | 2 | 3 | 4, { gorro: string; banda: string; torso: string; cuello: string; piernas: string; botas: string; medias: boolean }> = {
  1: { gorro: VERDE, banda: ROJO, torso: VERDE, cuello: ORO, piernas: ROJO, botas: VERDE, medias: false },
  2: { gorro: VERDE_OSC, banda: ROJO, torso: VERDE_OSC, cuello: ROJO, piernas: ROJO, botas: VERDE_OSC, medias: true },
  3: { gorro: VERDE, banda: ROJO, torso: ROJO, cuello: VERDE, piernas: ROJO, botas: VERDE, medias: true },
  4: { gorro: ROJO, banda: VERDE, torso: ROJO, cuello: '#ffffff', piernas: ROJO, botas: ROJO, medias: true },
};

/** Un duende de pie. Si hay foto, la cara va dentro del óvalo y el gorro queda por encima (como en los modelos de ejemplo). */
export function Duende({ modelo, foto, zoom = 1, ox = 0, oy = 0, rot = 0 }: { modelo: Modelo; foto?: string; zoom?: number; ox?: number; oy?: number; rot?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const est = useContext(EstiloCtx);
  if (modelo >= 5) {
    const m = IMAGENES[modelo];
    const bw = 2 * m.rx * 1.08 * zoom, bh = 2 * m.ry * 1.1 * zoom;
    return (
      <svg viewBox={`0 0 ${m.w} ${m.h}`} xmlns="http://www.w3.org/2000/svg" style={{ width: '100%', height: '100%', display: 'block' }} role="img" aria-label={`Duende ${MODELOS[modelo - 1].nombre}`}>
        <defs><MascaraCara id={`cara${uid}`} cx={m.cx} cy={m.cy} rx={m.rx} ry={m.ry} suave={est.suave} /></defs>
        <image href={m.src} x="0" y="0" width={m.w} height={m.h} />
        {foto && (
          <g>
            <g mask={`url(#cara${uid})`}>
              <rect x={m.cx - m.rx} y={m.cy - m.ry} width={2 * m.rx} height={2 * m.ry} fill={PIEL} />
              <image href={foto} style={{ filter: filtroFoto(est) }} x={m.cx - bw / 2 + ox * 2 * m.rx} y={m.cy - bh / 2 + oy * 2 * m.ry} width={bw} height={bh} preserveAspectRatio="xMidYMid slice" transform={`rotate(${rot} ${m.cx + ox * 2 * m.rx} ${m.cy + oy * 2 * m.ry})`} />
              {est.tinte > 0 && <rect x={m.cx - m.rx} y={m.cy - m.ry} width={2 * m.rx} height={2 * m.ry} fill="#ff9d6b" opacity={est.tinte} style={{ mixBlendMode: 'multiply' }} />}
            </g>
            {est.contorno && <ellipse cx={m.cx} cy={m.cy} rx={m.rx} ry={m.ry} fill="none" stroke={SOMBRA} strokeWidth="4" />}
          </g>
        )}
      </svg>
    );
  }
  const p = PALETA[modelo as 1 | 2 | 3 | 4];
  const falda = modelo === 4;
  const piernasY = falda ? 258 : 232;
  const fill = p.medias ? `url(#med${uid})` : p.piernas;
  const w = 76 * zoom, h = 84 * zoom;

  return (
    <svg viewBox="0 -45 200 385" xmlns="http://www.w3.org/2000/svg" style={{ width: '100%', height: '100%', display: 'block' }} role="img" aria-label={`Duende ${MODELOS[modelo - 1].nombre}`}>
      <defs>
        <MascaraCara id={`cara${uid}`} cx={100} cy={104} rx={35} ry={38} suave={est.suave} />
        <pattern id={`med${uid}`} width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="6" fill="#ffffff" /><rect y="6" width="12" height="6" fill={ROJO} />
        </pattern>
      </defs>

      {/* piernas y botas */}
      <rect x="77" y={piernasY} width="21" height={304 - piernasY} fill={fill} />
      <rect x="102" y={piernasY} width="21" height={304 - piernasY} fill={fill} />
      <path d="M74 298 L99 298 L99 316 Q97 328 76 328 Q56 328 60 317 Q70 317 74 306 Z" fill={p.botas} stroke="#00000022" />
      <path d="M126 298 L101 298 L101 316 Q103 328 124 328 Q144 328 140 317 Q130 317 126 306 Z" fill={p.botas} stroke="#00000022" />
      <circle cx="58" cy="318" r="5" fill={ORO} /><circle cx="142" cy="318" r="5" fill={ORO} />

      {/* torso */}
      {falda ? (
        <>
          <path d="M66 138 Q100 130 134 138 L138 202 L62 202 Z" fill={p.torso} />
          <path d="M60 196 L140 196 L160 266 L40 266 Z" fill={VERDE} />
          <polygon points="40,262 52,276 64,263 76,277 88,263 100,277 112,263 124,277 136,263 148,276 160,262" fill={VERDE} />
          <rect x="62" y="194" width="76" height="9" fill={MARRON} />
        </>
      ) : (
        <>
          <path d="M66 138 Q100 130 134 138 L146 238 L54 238 Z" fill={p.torso} />
          <polygon points="54,232 64,248 74,234 84,250 94,234 104,250 114,234 124,250 134,234 144,248 146,232" fill={p.torso} />
          <rect x="59" y="190" width="82" height="15" fill={MARRON} />
          <rect x="91" y="187" width="18" height="21" rx="2" fill={ORO} /><rect x="96" y="192" width="8" height="11" fill={MARRON} />
          {modelo === 3 && (<><circle cx="100" cy="162" r="4" fill={ORO} /><circle cx="100" cy="177" r="4" fill={ORO} /></>)}
        </>
      )}
      <polygon points="66,136 78,154 89,140 100,157 111,140 122,154 134,136 126,132 74,132" fill={p.cuello} />

      {/* brazos */}
      {modelo === 1 && (
        <g fill="none" stroke={p.torso} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round">
          <path d="M72 150 L44 178 L66 204" /><path d="M128 150 L156 178 L134 204" />
        </g>
      )}
      {modelo === 3 && (
        <g fill="none" stroke={p.torso} strokeWidth="15" strokeLinecap="round">
          <path d="M72 150 L36 140" /><path d="M128 150 L164 140" />
        </g>
      )}
      {modelo === 2 && (
        <g fill="none" stroke={p.torso} strokeWidth="15" strokeLinecap="round">
          <path d="M72 150 L58 202" /><path d="M128 150 L142 202" />
        </g>
      )}
      {modelo === 4 && (
        <g fill="none" stroke={p.torso} strokeWidth="14" strokeLinecap="round" strokeLinejoin="round">
          <path d="M72 150 L48 178 L68 198" /><path d="M128 150 L150 178 L134 196" />
        </g>
      )}
      {modelo === 1 && (<><circle cx="66" cy="206" r="7.5" fill={PIEL} /><circle cx="134" cy="206" r="7.5" fill={PIEL} /></>)}
      {modelo === 3 && (<><circle cx="29" cy="138" r="8.5" fill={PIEL} /><circle cx="171" cy="138" r="8.5" fill={PIEL} /></>)}
      {modelo === 4 && (<><circle cx="68" cy="200" r="7.5" fill={PIEL} />
        <rect x="128" y="188" width="30" height="24" rx="2" fill={ORO} stroke="#c9a400" /><rect x="140" y="188" width="6" height="24" fill={ROJO} />
        <circle cx="136" cy="198" r="7.5" fill={PIEL} /></>)}

      {/* regalos del modelo 2 */}
      {modelo === 2 && (
        <g>
          <rect x="58" y="206" width="84" height="48" rx="3" fill={VERDE_OSC} stroke="#1c5226" />
          {[[70, 216], [88, 232], [112, 218], [126, 240], [76, 244]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.2" fill={ORO} />)}
          <rect x="96" y="206" width="8" height="48" fill={ROJO} />
          <rect x="68" y="174" width="64" height="33" rx="3" fill={ROJO} stroke="#9b1b19" />
          {[[78, 184], [92, 196], [112, 186], [122, 198]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3" fill="#ffffff" />)}
          <rect x="96" y="174" width="8" height="33" fill={ORO} />
          <rect x="80" y="152" width="40" height="23" rx="3" fill="#fff6dc" stroke="#d8c690" />
          <rect x="96" y="152" width="8" height="23" fill={ROJO} />
          <ellipse cx="90" cy="148" rx="10" ry="6" fill={ROJO} /><ellipse cx="110" cy="148" rx="10" ry="6" fill={ROJO} /><circle cx="100" cy="150" r="4" fill="#9b1b19" />
          <circle cx="58" cy="208" r="7.5" fill={PIEL} /><circle cx="142" cy="208" r="7.5" fill={PIEL} />
        </g>
      )}

      {/* cabeza grande: orejas, cara y gorro (escala desde el mentón) */}
      <g transform="translate(100 142) scale(1.3) translate(-100 -142)">
      {/* orejas */}
      <path d="M67 98 L28 68 L69 120 Z" fill={PIEL} stroke={SOMBRA} /><path d="M64 100 L40 80 L66 113 Z" fill={SOMBRA} opacity="0.55" />
      <path d="M133 98 L172 68 L131 120 Z" fill={PIEL} stroke={SOMBRA} /><path d="M136 100 L160 80 L134 113 Z" fill={SOMBRA} opacity="0.55" />

      {/* cara */}
      {foto ? (
        <g>
          <g mask={`url(#cara${uid})`}>
            <rect x="60" y="62" width="80" height="84" fill={PIEL} />
            <image href={foto} style={{ filter: filtroFoto(est) }} x={100 - w / 2 + ox * 76} y={104 - h / 2 + oy * 84} width={w} height={h} preserveAspectRatio="xMidYMid slice" transform={`rotate(${rot} ${100 + ox * 76} ${104 + oy * 84})`} />
            {est.tinte > 0 && <rect x="60" y="62" width="80" height="84" fill="#ff9d6b" opacity={est.tinte} style={{ mixBlendMode: 'multiply' }} />}
          </g>
          {est.contorno && <ellipse cx="100" cy="104" rx="35" ry="38" fill="none" stroke={SOMBRA} strokeWidth="1.5" />}
        </g>
      ) : (
        <g>
          <ellipse cx="100" cy="104" rx="35" ry="38" fill={PIEL} stroke={SOMBRA} strokeWidth="1.5" />
          <circle cx="88" cy="112" r="3.2" fill={MARRON} /><circle cx="112" cy="112" r="3.2" fill={MARRON} />
          <path d="M88 124 Q100 135 112 124" fill="none" stroke={MARRON} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="80" cy="121" r="4.5" fill="#f4a38c" opacity="0.6" /><circle cx="120" cy="121" r="4.5" fill="#f4a38c" opacity="0.6" />
        </g>
      )}

      {/* gorro */}
      <path d="M58 78 C60 44 96 14 148 6 C137 26 139 54 142 78 Z" fill={p.gorro} stroke="#00000022" />
      <polygon points="54,72 63,90 75,78 87,92 100,79 113,92 125,78 137,90 146,72 146,62 54,62" fill={p.banda} stroke="#00000022" />
      <circle cx="150" cy="7" r="8" fill={ORO} stroke="#c9a400" />
      </g>
    </svg>
  );
}

/** Una escena con varios duendes. `personas` trae, para cada cara, la persona elegida (o nada: queda la cara en blanco). */
export function Escena({ id, personas, aj = [] }: { id: number; personas: (Persona | undefined)[]; aj?: Partial<Aj>[] }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const est = useContext(EstiloCtx);
  const e = ESCENAS.find(x => x.id === id);
  if (!e) return null;
  return (
    <svg viewBox={`0 0 ${e.w} ${e.h}`} xmlns="http://www.w3.org/2000/svg" style={{ width: '100%', height: '100%', display: 'block' }} role="img" aria-label={`Escena ${e.nombre}`}>
      <image href={e.src} x="0" y="0" width={e.w} height={e.h} />
      {e.slots.map((m0, i) => {
        const pr = personas[i];
        const a = { ...AJ0, ...(aj[i] || {}) };
        const m = { ...m0, cx: m0.cx + a.dx * 2 * m0.rx, cy: m0.cy + a.dy * 2 * m0.ry, rx: m0.rx * a.tam, ry: m0.ry * a.tam };
        const bw = 2 * m.rx * 1.08 * a.zoom, bh = 2 * m.ry * 1.1 * a.zoom;
        return (
          <g key={i}>
            <defs><MascaraCara id={`esc${uid}${i}`} cx={m.cx} cy={m.cy} rx={m.rx} ry={m.ry} suave={est.suave} /></defs>
            <g mask={`url(#esc${uid}${i})`}>
              <rect x={m.cx - m.rx} y={m.cy - m.ry} width={2 * m.rx} height={2 * m.ry} fill={PIEL} />
              {pr && <image href={pr.foto} style={{ filter: filtroFoto(est) }} x={m.cx - bw / 2 + a.ox * 2 * m.rx} y={m.cy - bh / 2 + a.oy * 2 * m.ry} width={bw} height={bh} preserveAspectRatio="xMidYMid slice" transform={`rotate(${a.rot} ${m.cx + a.ox * 2 * m.rx} ${m.cy + a.oy * 2 * m.ry})`} />}
              {pr && est.tinte > 0 && <rect x={m.cx - m.rx} y={m.cy - m.ry} width={2 * m.rx} height={2 * m.ry} fill="#ff9d6b" opacity={est.tinte} style={{ mixBlendMode: 'multiply' }} />}
            </g>
            {est.contorno && <ellipse cx={m.cx} cy={m.cy} rx={m.rx} ry={m.ry} fill="none" stroke={SOMBRA} strokeWidth="2.5" />}
            {m0.hat && <image href={m0.hat.src} x={m0.hat.x} y={m0.hat.y} width={m0.hat.w} height={m0.hat.h} />}
          </g>
        );
      })}
    </svg>
  );
}

const leerFoto = (file: File): Promise<string> => new Promise((res, rej) => {
  const r = new FileReader();
  r.onerror = () => rej(new Error('lectura'));
  r.onload = () => {
    const img = new Image();
    img.onerror = () => rej(new Error('imagen'));
    img.onload = () => {
      const k = Math.min(1, 480 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    img.src = r.result as string;
  };
  r.readAsDataURL(file);
});

export default function TabNavidad() {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [escenas, setEscenas] = useState<EscenaItem[]>([]);
  const [estilo, setEstilo] = useState<Estilo>(ESTILO0);
  const [listo, setListo] = useState(false);
  const [modeloNuevo, setModeloNuevo] = useState<Modelo>(1);
  const [aviso, setAviso] = useState('');
  const [cols, setCols] = useState(2);
  const [filas, setFilas] = useState(2);
  const [titulo, setTitulo] = useState('Duendes navideños');
  const [nombres, setNombres] = useState(true);
  const [corte, setCorte] = useState(true);
  const hojasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { const raw = localStorage.getItem(LS); if (raw) setPersonas(JSON.parse(raw)); } catch { /* sin localStorage */ }
    try { const raw = localStorage.getItem(LS_EST); if (raw) setEstilo({ ...ESTILO0, ...JSON.parse(raw) }); } catch { /* sin localStorage */ }
    try { const raw = localStorage.getItem(LS_ESC); if (raw) setEscenas(JSON.parse(raw)); } catch { /* sin localStorage */ }
    setListo(true);
  }, []);
  useEffect(() => {
    if (!listo) return;
    try { localStorage.setItem(LS, JSON.stringify(personas)); }
    catch { setAviso('No entran más fotos guardadas en este navegador: se mantienen hasta que cierres la pestaña.'); }
  }, [personas, listo]);
  useEffect(() => {
    if (!listo) return;
    try { localStorage.setItem(LS_EST, JSON.stringify(estilo)); } catch { /* sin lugar */ }
  }, [estilo, listo]);
  useEffect(() => {
    if (!listo) return;
    try { localStorage.setItem(LS_ESC, JSON.stringify(escenas)); } catch { /* sin lugar */ }
  }, [escenas, listo]);

  const subir = async (files: FileList | null) => {
    if (!files?.length) return;
    setAviso('');
    const nuevas: Persona[] = [];
    let fallo = 0;
    for (const f of Array.from(files)) {
      try {
        const foto = await leerFoto(f);
        nuevas.push({ id: nuevoId(), nombre: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), foto, modelo: ((personas.length + nuevas.length) % MODELOS.length + 1) as Modelo, zoom: 1, ox: 0, oy: 0, imprimir: true });
      } catch { fallo++; }
    }
    // el modelo elegido arriba va para la primera foto de esta tanda; después se van alternando
    if (nuevas.length) { nuevas[0].modelo = modeloNuevo; setPersonas(p => [...p, ...nuevas]); }
    if (fallo) setAviso(`${fallo} ${fallo === 1 ? 'archivo no se pudo leer' : 'archivos no se pudieron leer'} (probá con JPG o PNG).`);
  };
  const cambiar = (id: string, c: Partial<Persona>) => setPersonas(p => p.map(x => x.id === id ? { ...x, ...c } : x));
  const quitar = (id: string) => { setPersonas(p => p.filter(x => x.id !== id)); setEscenas(es => es.map(e => ({ ...e, caras: e.caras.map(c => c === id ? null : c) }))); };
  const sumarEscena = (id: number) => {
    const e = ESCENAS.find(x => x.id === id)!;
    // las caras se reparten entre las personas que ya subiste, en orden
    setEscenas(es => [...es, { id: nuevoId(), escena: id, caras: e.slots.map((_, i) => personas[i]?.id ?? null), imprimir: true }]);
  };
  const cambiarEscena = (id: string, c: Partial<EscenaItem>) => setEscenas(es => es.map(x => x.id === id ? { ...x, ...c } : x));
  const quitarEscena = (id: string) => setEscenas(es => es.filter(x => x.id !== id));

  const aImprimir: Item[] = [
    ...personas.filter(p => p.imprimir).map(p => ({ key: p.id, nombre: p.nombre, escala: p.escala, persona: p })),
    ...escenas.filter(e => e.imprimir).map(e => ({
      key: e.id, escala: e.escala, escena: e,
      nombre: e.caras.map(c => personas.find(p => p.id === c)?.nombre).filter(Boolean).join(' y '),
    })),
  ];
  const porHoja = cols * filas;
  const hojas: Item[][] = [];
  for (let i = 0; i < aImprimir.length; i += porHoja) hojas.push(aImprimir.slice(i, i + porHoja));

  const imprimir = () => {
    const html = hojasRef.current?.innerHTML;
    if (!html) return;
    const w = window.open('', '_blank');
    if (!w) { setAviso('El navegador bloqueó la ventana de impresión. Permití las ventanas emergentes para este sitio.'); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${titulo}</title><style>
@page{size:A4;margin:0}
html,body{margin:0;padding:0;background:#fff}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.hoja-n{width:210mm!important;height:297mm!important;aspect-ratio:auto!important;max-width:none!important;border:none!important;margin:0!important;box-sizing:border-box;overflow:hidden;break-after:page;page-break-after:always}
.hoja-n:last-child{break-after:auto;page-break-after:auto}
</style></head><body>${html}</body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 500);
  };

  return (
    <EstiloCtx.Provider value={estilo}>
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-red-500/10 text-red-400 flex items-center justify-center"><Gift size={22} /></div>
        <div>
          <h2 className="text-xl font-black text-white">Navidad · Duendes del equipo</h2>
          <p className="text-xs text-slate-400">Subí las fotos de los empleados, acomodá la cara dentro del duende y armá la hoja para imprimir.</p>
        </div>
      </div>

      {/* Modelos */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-black text-white">1. Elegí un modelo y subí las fotos</p>
            <p className="text-xs text-slate-400">El modelo elegido se usa para la primera foto; después los modelos se alternan y los podés cambiar duende por duende.</p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-black rounded-xl text-sm cursor-pointer">
            <Upload size={16} />Subir fotos de empleados
            <input type="file" accept="image/*" multiple className="hidden" onChange={e => { subir(e.target.files); e.target.value = ''; }} />
          </label>
        </div>
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {MODELOS.map(m => (
            <button key={m.id} type="button" onClick={() => setModeloNuevo(m.id)}
              className={`rounded-2xl border p-3 text-center transition ${modeloNuevo === m.id ? 'border-blue-500 bg-blue-500/10' : 'border-slate-700 hover:border-slate-500'}`}>
              <div className="h-44"><Duende modelo={m.id} /></div>
              <p className="text-sm font-black text-white mt-1">{m.nombre}</p>
            </button>
          ))}
        </div>
        {aviso && <p className="text-xs text-amber-300">{aviso}</p>}
      </div>

      {/* Personas */}
      <div className="space-y-3">
        <p className="font-black text-white">2. Acomodá cada cara {personas.length > 0 && <span className="text-slate-500 font-bold text-sm">· {personas.length}</span>}</p>
        {personas.length === 0 && <p className="text-center text-slate-500 font-bold py-10 bg-slate-900 border border-slate-800 rounded-2xl">Todavía no subiste fotos. Probá con una foto de frente y bien iluminada.</p>}
        <div className="grid md:grid-cols-2 gap-3">
          {personas.map(p => (
            <div key={p.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex gap-4">
              <div className="w-28 h-48 shrink-0"><Duende modelo={p.modelo} foto={p.foto} zoom={p.zoom} ox={p.ox} oy={p.oy} rot={p.rot} /></div>
              <div className="flex-1 min-w-0 space-y-2.5">
                <input value={p.nombre} onChange={e => cambiar(p.id, { nombre: e.target.value })} placeholder="Nombre"
                  className="w-full bg-slate-800 border border-slate-700 text-white rounded-lg px-2.5 py-1.5 text-sm font-bold outline-none focus:border-blue-500" />
                <div className="flex flex-wrap gap-1.5">
                  {MODELOS.map(m => (
                    <button key={m.id} type="button" onClick={() => cambiar(p.id, { modelo: m.id })}
                      className={`px-2 py-1 rounded-lg text-[11px] font-black border ${p.modelo === m.id ? 'bg-blue-600 border-blue-500 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{m.nombre}</button>
                  ))}
                </div>
                {([['Tamaño de la cara', 'zoom', 0.6, 2.5, 0.05], ['Mover a los costados', 'ox', -0.5, 0.5, 0.01], ['Mover arriba / abajo', 'oy', -0.5, 0.5, 0.01], ['Girar la cara', 'rot', -180, 180, 5]] as const).map(([et, campo, mn, mx, st]) => (
                  <label key={campo} className="block">
                    <span className="text-[10px] text-slate-500 uppercase font-bold">{et}{campo === 'rot' ? ` · ${p.rot ?? 0}°` : ''}</span>
                    <input type="range" min={mn} max={mx} step={st} value={p[campo] ?? 0} onChange={e => cambiar(p.id, { [campo]: Number(e.target.value) })} className="w-full accent-blue-500" />
                  </label>
                ))}
                <label className="block">
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Tamaño del duende en la hoja · {Math.round((p.escala ?? 1) * 100)} %</span>
                  <input type="range" min={0.5} max={1.5} step={0.05} value={p.escala ?? 1} onChange={e => cambiar(p.id, { escala: Number(e.target.value) })} className="w-full accent-blue-500" />
                </label>
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-400 cursor-pointer select-none">
                    <input type="checkbox" checked={p.imprimir} onChange={e => cambiar(p.id, { imprimir: e.target.checked })} className="accent-blue-500" />Imprimir
                  </label>
                  <button type="button" onClick={() => quitar(p.id)} title="Quitar" className="p-1.5 text-slate-500 hover:text-red-400"><Trash2 size={15} /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Escenas con varios duendes */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div>
          <p className="font-black text-white">Escenas con varios duendes <span className="text-slate-500 font-bold text-sm">(opcional)</span></p>
          <p className="text-xs text-slate-400">Tocá una escena para sumarla y elegí qué empleado va en cada cara. Usan las mismas fotos, pero los ajustes de cada cara en la escena son independientes de los del duende suelto.</p>
        </div>
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {ESCENAS.map(e => (
            <button key={e.id} type="button" onClick={() => sumarEscena(e.id)} className="rounded-2xl border border-slate-700 hover:border-blue-500 p-3 text-center transition">
              <div className="h-36 bg-white rounded-lg p-1"><Escena id={e.id} personas={[]} /></div>
              <p className="text-xs font-black text-white mt-1.5">+ {e.nombre}</p>
            </button>
          ))}
        </div>
        {escenas.length > 0 && (
          <div className="grid md:grid-cols-2 gap-3">
            {escenas.map(it => {
              const def = ESCENAS.find(x => x.id === it.escena)!;
              return (
                <div key={it.id} className="bg-slate-800/60 border border-slate-700 rounded-2xl p-4 flex gap-4">
                  <div className="w-32 h-44 shrink-0 bg-white rounded-lg p-1"><Escena id={it.escena} personas={it.caras.map(c => personas.find(x => x.id === c))} aj={it.aj} /></div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <p className="font-black text-white text-sm">{def.nombre}</p>
                    {def.slots.map((_, i) => {
                      const a = { ...AJ0, ...(it.aj?.[i] || {}) };
                      const set = (c: Partial<Aj>) => cambiarEscena(it.id, { aj: def.slots.map((_, j) => j === i ? { ...a, ...c } : (it.aj?.[j] || {})) });
                      const ctl: [string, keyof Aj, number, number, number, string][] = [
                        ['Tamaño del óvalo', 'tam', 0.6, 2.5, 0.05, '%'], ['Mover el óvalo ← →', 'dx', -1, 1, 0.02, ''], ['Mover el óvalo ↑ ↓', 'dy', -1, 1, 0.02, ''],
                        ['Zoom de la foto', 'zoom', 0.6, 3, 0.05, '%'], ['Mover la foto ← →', 'ox', -0.7, 0.7, 0.01, ''], ['Mover la foto ↑ ↓', 'oy', -0.7, 0.7, 0.01, ''], ['Girar la foto', 'rot', -180, 180, 5, '°'],
                      ];
                      return (
                        <details key={i} className="bg-slate-800/60 rounded-xl p-2.5" open={def.slots.length <= 2}>
                          <summary className="cursor-pointer text-[11px] font-black text-slate-300 select-none">Cara {i + 1}{it.caras[i] ? ` · ${personas.find(x => x.id === it.caras[i])?.nombre ?? ''}` : ''}</summary>
                          <div className="space-y-1.5 pt-2">
                            <select value={it.caras[i] ?? ''} onChange={e => cambiarEscena(it.id, { caras: it.caras.map((c, j) => j === i ? (e.target.value || null) : c) })}
                              className="w-full bg-slate-800 border border-slate-700 text-white rounded-lg px-2 py-1.5 text-sm">
                              <option value="">(en blanco)</option>
                              {personas.map(pp => <option key={pp.id} value={pp.id}>{pp.nombre || 'Sin nombre'}</option>)}
                            </select>
                            {ctl.map(([et, k, mn, mx, st, u]) => (
                              <label key={k} className="block">
                                <span className="text-[10px] text-slate-500 uppercase font-bold">{et}{u === '%' ? ` · ${Math.round(a[k] * 100)} %` : u === '°' ? ` · ${a[k]}°` : ''}</span>
                                <input type="range" min={mn} max={mx} step={st} value={a[k]} onChange={e => set({ [k]: Number(e.target.value) })} className="w-full accent-blue-500" />
                              </label>
                            ))}
                            <button type="button" onClick={() => set({ ...AJ0 })} className="text-[10px] font-black text-slate-400 hover:text-white">Volver a lo original</button>
                          </div>
                        </details>
                      );
                    })}
                    <label className="block">
                      <span className="text-[10px] text-slate-500 uppercase font-bold">Tamaño en la hoja · {Math.round((it.escala ?? 1) * 100)} %</span>
                      <input type="range" min={0.5} max={1.5} step={0.05} value={it.escala ?? 1} onChange={e => cambiarEscena(it.id, { escala: Number(e.target.value) })} className="w-full accent-blue-500" />
                    </label>
                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-400 cursor-pointer select-none">
                        <input type="checkbox" checked={it.imprimir} onChange={e => cambiarEscena(it.id, { imprimir: e.target.checked })} className="accent-blue-500" />Imprimir
                      </label>
                      <button type="button" onClick={() => quitarEscena(it.id)} title="Quitar" className="p-1.5 text-slate-500 hover:text-red-400"><Trash2 size={15} /></button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Integración de las caras */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-black text-white">Mezclar las caras con el cuerpo</p>
            <p className="text-xs text-slate-400">Suaviza el borde de la foto y la acerca al color del dibujo. Se aplica a todas las caras, sueltas y en escenas.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEstilo({ ...ESTILO0, suave: 0.35, tinte: 0.2, contraste: 1.05, saturacion: 1.1 })} className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-black">Sugerido</button>
            <button type="button" onClick={() => setEstilo({ ...ESTILO0, suave: 0, tinte: 0, contorno: true })} className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-xs font-black">Sin mezcla (borde duro)</button>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-2">
          {([['Borde suave', 'suave', 0, 0.6, 0.02, 100], ['Tinte cálido', 'tinte', 0, 0.6, 0.02, 100], ['Brillo', 'brillo', 0.6, 1.5, 0.02, 100], ['Contraste', 'contraste', 0.6, 1.6, 0.02, 100], ['Color (saturación)', 'saturacion', 0, 2, 0.05, 100]] as const).map(([et, k, mn, mx, st, m]) => (
            <label key={k} className="block">
              <span className="text-[10px] text-slate-500 uppercase font-bold">{et} · {Math.round(estilo[k] * m)} %</span>
              <input type="range" min={mn} max={mx} step={st} value={estilo[k]} onChange={e => setEstilo(x => ({ ...x, [k]: Number(e.target.value) }))} className="w-full accent-blue-500" />
            </label>
          ))}
          <label className="flex items-center gap-2 text-xs font-bold text-slate-400 cursor-pointer select-none self-end pb-1">
            <input type="checkbox" checked={estilo.contorno} onChange={e => setEstilo(x => ({ ...x, contorno: e.target.checked }))} className="accent-blue-500" />Dibujar contorno alrededor de la cara
          </label>
        </div>
      </div>

      {/* Hoja */}
      {aImprimir.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p className="font-black text-white">3. Hoja para imprimir <span className="text-slate-500 font-bold text-sm">· {hojas.length} {hojas.length === 1 ? 'hoja' : 'hojas'} A4</span></p>
            <button type="button" onClick={imprimir} className="inline-flex items-center gap-2 px-4 py-2.5 bg-green-600 hover:bg-green-500 text-white font-black rounded-xl text-sm"><Printer size={16} />Imprimir o guardar PDF</button>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-400">
            <label className="flex items-center gap-2">Título
              <input value={titulo} onChange={e => setTitulo(e.target.value)} className="bg-slate-800 border border-slate-700 text-white rounded-lg px-2.5 py-1.5 text-sm outline-none focus:border-blue-500" />
            </label>
            <label className="flex items-center gap-2">Duendes por hoja
              <select value={`${cols}x${filas}`} onChange={e => { const [c, f] = e.target.value.split('x').map(Number); setCols(c); setFilas(f); }}
                className="py-1.5 px-2 rounded-lg border border-slate-700 bg-slate-800 text-white">
                <option value="2x2">4 (2 × 2)</option><option value="2x3">6 (2 × 3)</option><option value="3x3">9 (3 × 3)</option><option value="3x4">12 (3 × 4)</option>
              </select>
            </label>
            <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={nombres} onChange={e => setNombres(e.target.checked)} className="accent-blue-500" />Mostrar nombres</label>
            <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={corte} onChange={e => setCorte(e.target.checked)} className="accent-blue-500" />Líneas de corte</label>
          </div>
          <div className="bg-slate-800/50 rounded-xl p-4 overflow-x-auto">
            <div ref={hojasRef} style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
              {hojas.map((grupo, i) => (
                <div key={i} className="hoja-n" style={{ width: '100%', maxWidth: 560, aspectRatio: '210 / 297', background: '#ffffff', border: '1px solid #d4d4d8', boxSizing: 'border-box', padding: '5%', display: 'flex', flexDirection: 'column', fontFamily: "'Trebuchet MS', 'Segoe UI', Arial, sans-serif" }}>
                  <div style={{ textAlign: 'center', fontWeight: 900, fontSize: 'clamp(16px, 4.4cqw, 34px)', letterSpacing: '0.04em', color: '#d62d2a', textTransform: 'uppercase', paddingBottom: '2%', containerType: 'inline-size' }}>
                    <span style={{ fontSize: 'inherit' }}>{titulo}</span>
                  </div>
                  <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${filas}, 1fr)`, gap: '2%' }}>
                    {grupo.map(p => (
                      <div key={p.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minHeight: 0, minWidth: 0, padding: '2%', boxSizing: 'border-box', border: corte ? '1px dashed #b4b4b8' : 'none', borderRadius: 10 }}>
                        <div style={{ flex: 1, minHeight: 0, width: '100%', transform: `scale(${p.escala ?? 1})`, transformOrigin: '50% 100%' }}>{p.persona ? <Duende modelo={p.persona.modelo} foto={p.persona.foto} zoom={p.persona.zoom} ox={p.persona.ox} oy={p.persona.oy} rot={p.persona.rot} /> : <Escena id={p.escena!.escena} personas={p.escena!.caras.map(c => personas.find(x => x.id === c))} aj={p.escena!.aj} />}</div>
                        {nombres && <div style={{ fontWeight: 800, color: '#2e7d3a', fontSize: 'clamp(9px, 1.6vw, 15px)', textAlign: 'center', paddingTop: 4, lineHeight: 1.1 }}>{p.nombre}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-slate-500">Al tocar el botón se abre la ventana de impresión: elegí tu impresora o «Guardar como PDF». Para que salgan los colores, dejá activados los gráficos de fondo.</p>
        </div>
      )}
    </div>
    </EstiloCtx.Provider>
  );
}
