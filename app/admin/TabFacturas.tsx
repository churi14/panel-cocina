'use client';
import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import TabRegistro from './TabRegistro';
import TabFactura from './TabFactura';

/** Una sola sección de facturas: lista, pagos y por insumo (Registro) + botón para cargar con IA / ingresos a stock. */
export default function TabFacturas() {
  const [modo, setModo] = useState<'lista' | 'ia'>('lista');
  if (modo === 'ia') return (
    <div className="space-y-4">
      <button onClick={() => setModo('lista')} className="flex items-center gap-2 text-sm font-bold text-slate-400 hover:text-white"><ArrowLeft size={16} /> Volver a facturas</button>
      <TabFactura />
    </div>
  );
  return <TabRegistro onIA={() => setModo('ia')} />;
}
