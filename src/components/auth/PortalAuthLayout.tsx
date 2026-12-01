import React, { useEffect, useState } from 'react';
import { Leaf } from 'lucide-react';
import { getCompanyDisplayName } from '../../utils/companyBranding';

interface MarcaPublica {
  companyName: string;
  companyLogo: string;
  showCompanyName: boolean;
}

/** Logo e nome da empresa (Personalização), liberados para a tela pública. */
function useMarcaPublica(): MarcaPublica | null {
  const [marca, setMarca] = useState<MarcaPublica | null>(null);
  useEffect(() => {
    let ativo = true;
    import('../../services/supabase')
      .then(({ supabase }) => supabase.rpc('marca_empresa_publica'))
      .then(({ data }) => {
        const linha = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : null;
        if (ativo && linha) {
          setMarca({
            companyName: (linha.company_name as string) || '',
            companyLogo: (linha.company_logo as string) || '',
            showCompanyName: linha.show_company_name !== false,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, []);
  return marca;
}

const PASSOS = [
  ['Receba as cotações', 'Aviso na hora em que uma carga é destinada a você.'],
  ['Envie o frete por tonelada', 'O total da carga é calculado automaticamente.'],
  ['Acompanhe as aprovações', 'Veja o que foi aprovado e o histórico das suas propostas.'],
];

/**
 * Login do portal da transportadora (opção C): à esquerda a marca da empresa e
 * o passo a passo; à direita o cartão de acesso no padrão do sistema. No
 * celular as colunas ficam uma embaixo da outra.
 */
export default function PortalAuthLayout({
  title,
  subtitle,
  tone = 'emerald',
  children,
}: {
  title: string;
  subtitle?: string;
  tone?: 'emerald' | 'amber';
  children: React.ReactNode;
}) {
  const marca = useMarcaPublica();
  const nome = marca ? getCompanyDisplayName(marca) : '';
  const logo =
    marca?.companyLogo && /^data:image\//.test(marca.companyLogo) ? marca.companyLogo : '';

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-700 px-5 py-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-0 h-[26rem] w-[26rem] rounded-full bg-emerald-400/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-16 h-[26rem] w-[26rem] rounded-full bg-lime-300/15 blur-3xl"
      />
      <div className="relative grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[1fr_400px] lg:gap-16">
        <section className="text-white">
          <div className="flex items-center gap-3">
            {logo ? (
              <span className="grid h-12 min-w-12 place-items-center rounded-xl bg-white px-2 py-1.5">
                <img
                  src={logo}
                  alt={nome || 'Logo da empresa'}
                  className="max-h-9 max-w-[140px] object-contain"
                />
              </span>
            ) : (
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20">
                <Leaf className="h-6 w-6" aria-hidden="true" />
              </span>
            )}
            {(nome || !logo) && (
              <span className="text-2xl font-black tracking-tight">{nome || 'FertCalc Pro'}</span>
            )}
          </div>
          <h1 className="mt-8 text-4xl font-black leading-tight sm:text-5xl">
            Portal da
            <br />
            Transportadora
          </h1>
          <ol className="mt-8 hidden space-y-5 sm:block">
            {PASSOS.map(([titulo, texto], index) => (
              <li key={titulo} className="flex gap-4">
                <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/10 font-black ring-1 ring-white/20">
                  {index + 1}
                </span>
                <span>
                  <strong className="block text-base">{titulo}</strong>
                  <span className="text-sm text-emerald-100/75">{texto}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
        <div className="rounded-3xl border border-white/15 bg-white/10 p-6 shadow-2xl shadow-black/20 backdrop-blur-xl sm:p-8">
          <div className="mb-6">
            <h2 className="text-2xl font-black text-white">{title}</h2>
            <p
              className={`mt-1.5 text-[15px] ${tone === 'amber' ? 'text-amber-200' : 'text-emerald-100/80'}`}
            >
              {subtitle || 'Use o acesso enviado pela logística.'}
            </p>
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}
