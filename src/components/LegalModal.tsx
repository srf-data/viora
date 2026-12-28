import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Lock, ShieldCheck, X } from 'lucide-react';

interface LegalModalProps {
  open: boolean;
  tab: 'privacy' | 'terms';
  onChangeTab: (tab: 'privacy' | 'terms') => void;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  open,
  tab,
  onChangeTab,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-2.5 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="viora-card w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
        style={{ backgroundColor: 'var(--bg-card)' }}
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
            >
              {tab === 'privacy' ? <ShieldCheck size={18} /> : <FileText size={18} />}
            </div>
            <div>
              <h3 className="font-display text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                {tab === 'privacy'
                  ? 'Política de Privacidade & Proteção de Dados (LGPD)'
                  : 'Termos de Uso — Viora'}
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Lei Geral de Proteção de Dados (Lei nº 13.709/2018) • Versão 1.0
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Fechar"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab switcher */}
        <div
          className="px-6 py-2.5 border-b flex items-center gap-2 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-muted)' }}
        >
          <button
            type="button"
            onClick={() => onChangeTab('privacy')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: tab === 'privacy' ? 'var(--bg-card)' : 'transparent',
              color: tab === 'privacy' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            Privacidade &amp; LGPD
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('terms')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: tab === 'terms' ? 'var(--bg-card)' : 'transparent',
              color: tab === 'terms' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            Termos de Uso
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          className="p-6 overflow-y-auto space-y-4 text-xs leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          {tab === 'privacy' ? (
            <>
              <div
                className="p-3.5 rounded-xl border flex items-start gap-2.5"
                style={{
                  backgroundColor: 'var(--income-soft)',
                  borderColor: 'rgba(52,211,153,0.28)',
                }}
              >
                <Lock size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--income)' }} />
                <p style={{ color: 'var(--text-primary)' }}>
                  <strong>Garantia de isolamento total:</strong> seus dados financeiros pertencem
                  exclusivamente a você. O banco de dados da Viora utiliza{' '}
                  <strong>Row Level Security (RLS)</strong> vinculado ao seu identificador único de
                  usuário — é tecnicamente impossível que outro usuário visualize, altere ou acesse
                  suas movimentações, contas, cartões ou investimentos.
                </p>
              </div>

              <section className="space-y-1.5">
                <h4 className="font-semibold text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  1. Dados coletados e finalidade
                </h4>
                <p>
                  Coletamos apenas os dados estritamente necessários para operar sua conta: nome,
                  e-mail de acesso e os registros financeiros que você mesmo insere ou importa
                  (movimentações, contas, cartões, metas, planejamento e investimentos). Esses dados
                  são usados exclusivamente para exibir seu painel financeiro pessoal.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-semibold text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  2. Segurança, criptografia e isolamento
                </h4>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Trânsito criptografado:</strong> toda comunicação ocorre via HTTPS/TLS.
                  </li>
                  <li>
                    <strong>Senhas protegidas:</strong> senhas passam por hash criptográfico seguro
                    no provedor de autenticação (Supabase Auth) e nunca são armazenadas ou visíveis
                    em texto puro.
                  </li>
                  <li>
                    <strong>Isolamento no banco (RLS):</strong> políticas de segurança em nível de
                    linha garantem que cada consulta retorne somente os dados do usuário autenticado.
                  </li>
                  <li>
                    <strong>Sem senhas bancárias:</strong> a Viora nunca solicita senhas de bancos,
                    números completos de cartão ou códigos CVV.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-semibold text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  3. Compartilhamento e uso opcional de IA
                </h4>
                <p>
                  A Viora <strong>não vende, aluga ou compartilha</strong> seus dados pessoais com
                  terceiros para fins comerciais ou publicitários. Quando você aciona
                  voluntariamente recursos de Inteligência Artificial (como <em>Registro IA</em> ou{' '}
                  <em>Insights</em>), apenas o texto ou resumo agregado daquela solicitação é
                  enviado de forma segura pelo servidor ao modelo de IA (Google Gemini) para
                  gerar sua resposta, sem exposição de credenciais ou dados de identificação civil.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-semibold text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  4. Seus direitos como titular (Art. 18 da LGPD)
                </h4>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Acesso e correção:</strong> visualize e edite qualquer dado diretamente
                    no aplicativo.
                  </li>
                  <li>
                    <strong>Portabilidade:</strong> exporte seus dados a qualquer momento em{' '}
                    <strong>Excel (.xlsx)</strong> ou <strong>PDF</strong>.
                  </li>
                  <li>
                    <strong>Eliminação:</strong> você pode apagar todos os seus dados financeiros a
                    qualquer momento pelo menu do perfil (<em>Zerar meus dados</em>) ou solicitar a
                    exclusão definitiva da conta.
                  </li>
                </ul>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  1. Aceite e uso da plataforma
                </h4>
                <p>
                  Ao criar sua conta na <strong>Viora</strong>, você concorda com estes Termos de
                  Uso e com a nossa Política de Privacidade (LGPD). O acesso é pessoal e
                  intransferível, sendo de sua responsabilidade manter sua senha em sigilo.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-semibold text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  2. Natureza informativa das ferramentas
                </h4>
                <p>
                  A Viora é uma plataforma de organização e controle financeiro pessoal. Cálculos de
                  rendimentos (como simulações de CDI/IR), projeções de faturas, metas e insights
                  gerados por IA têm caráter exclusivamente informativo e educacional, não
                  constituindo recomendação de investimento, consultoria financeira ou assessoria
                  tributária.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-semibold text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  3. Propriedade dos seus dados
                </h4>
                <p>
                  Todos os registros financeiros inseridos por você permanecem de sua exclusiva
                  propriedade. Você pode exportá-los ou removê-los quando desejar.
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="font-semibold text-[13px]" style={{ color: 'var(--text-primary)' }}>
                  4. Atualizações
                </h4>
                <p>
                  Estes termos podem ser atualizados para refletir melhorias de segurança ou
                  requisitos legais. Alterações relevantes serão comunicadas dentro da plataforma.
                </p>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-6 py-3.5 border-t flex items-center justify-end shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            Entendi
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
