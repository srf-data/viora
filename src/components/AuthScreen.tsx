import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, Moon, ShieldCheck, Sparkles, Sun, User } from 'lucide-react';
import { useAuth } from '../store/authStore';
import { useFinance } from '../store/financeStore';
import { VioraLogo } from './VioraLogo';
import { LegalModal } from './LegalModal';

export const AuthScreen: React.FC = () => {
  const { login, register, verifyEmailToken, resendVerificationEmail, enterDemo, isCloudMode } = useAuth();
  const { theme, toggleTheme } = useFinance();

  const [mode, setMode] = useState<'login' | 'register' | 'verify'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpToken, setOtpToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedLgpd, setAcceptedLgpd] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'privacy' | 'terms'>('privacy');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      if (mode === 'verify') {
        const res = await verifyEmailToken(email, otpToken);
        if (!res.ok) setError(res.error ?? 'Código inválido.');
      } else if (mode === 'login') {
        const res = await login(email, password);
        if (!res.ok) {
          setError(res.error ?? 'Erro ao entrar.');
          if (res.needsEmailVerification) {
            setMode('verify');
          }
        }
      } else {
        if (password !== confirmPassword) {
          setError('As senhas não coincidem.');
          return;
        }
        if (!acceptedLgpd) {
          setError('Você precisa aceitar os Termos de Uso e a Política de Privacidade (LGPD) para criar sua conta.');
          return;
        }
        const res = await register(name, email, password);
        if (!res.ok) setError(res.error ?? 'Erro ao cadastrar.');
        else if (res.needsEmailVerification) {
          setInfo(res.info ?? 'Digite o código enviado para seu e-mail.');
          setMode('verify');
        } else if (res.info) {
          setInfo(res.info);
          setMode('login');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const res = await resendVerificationEmail(email);
      if (!res.ok) setError(res.error ?? 'Não foi possível reenviar.');
      else if (res.info) setInfo(res.info);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col lg:flex-row relative overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      {/* Top right theme toggle */}
      <button
        onClick={toggleTheme}
        className="absolute top-5 right-5 z-20 p-2.5 rounded-xl border transition-colors cursor-pointer"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
        title={theme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
      >
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>

      {/* Left Brand Panel */}
      <div
        className="hidden lg:flex lg:w-[46%] flex-col justify-between p-12 border-r relative"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <VioraLogo size="lg" />

        <div className="max-w-md space-y-6">
          <div
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
          >
            <Sparkles size={14} />
            Gestão financeira pessoal inteligente
          </div>

          <h1
            className="font-display text-4xl font-bold leading-tight tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            Sua vida financeira, em equilíbrio.
          </h1>

          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Transforme planilhas complexas em clareza diária. Lance gastos em linguagem natural,
            acompanhe faturas de múltiplos bancos e projete sua independência financeira em um só
            lugar.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              { label: 'Lançamento natural', desc: 'Digite como fala e confirme em 1 clique' },
              { label: 'Cartões & Faturas', desc: '9 bancos brasileiros com projeção real' },
              { label: 'Controle & Metas', desc: 'Previsto × Realizado e Independenciômetro' },
              { label: 'Privacidade & LGPD', desc: 'Isolamento total por conta (RLS) e criptografia' },
            ].map((feat) => (
              <div
                key={feat.label}
                className="p-3.5 rounded-2xl border"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {feat.label}
                </div>
                <div className="text-[11px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {feat.desc}
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          © {new Date().getFullYear()} Viora • Moeda BRL • Formato Brasileiro
        </p>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[420px] space-y-6 animate-fade-up">
          <div className="lg:hidden flex justify-center mb-4">
            <VioraLogo size="lg" showTagline />
          </div>

          <div className="viora-card p-7 sm:p-8 space-y-6">
            {/* Tabs Login / Cadastro */}
            <div
              className="grid grid-cols-2 p-1 rounded-xl"
              style={{ backgroundColor: 'var(--bg-muted)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className="py-2 text-sm font-medium rounded-lg transition-all cursor-pointer"
                style={{
                  backgroundColor: mode === 'login' ? 'var(--bg-card)' : 'transparent',
                  color: mode === 'login' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: mode === 'login' ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className="py-2 text-sm font-medium rounded-lg transition-all cursor-pointer"
                style={{
                  backgroundColor: mode === 'register' ? 'var(--bg-card)' : 'transparent',
                  color: mode === 'register' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: mode === 'register' ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                Criar conta
              </button>
            </div>

            <div>
              <h2 className="font-display text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                {mode === 'verify'
                  ? 'Confirme seu e-mail'
                  : mode === 'login'
                  ? 'Bem-vindo de volta'
                  : 'Crie sua conta no Viora'}
              </h2>
              <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                {mode === 'verify'
                  ? `Digite o código de 6 dígitos enviado para ${email || 'seu e-mail'}.`
                  : mode === 'login'
                  ? 'Acesse seu painel financeiro com segurança.'
                  : 'Comece gratuitamente com sua conta pessoal isolada.'}
              </p>
            </div>

            {!isCloudMode && (
              <div
                className="px-3.5 py-2.5 rounded-xl text-[11.5px] leading-snug border"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                <strong style={{ color: 'var(--accent-secondary)' }}>Modo local de validação:</strong>{' '}
                sem Supabase conectado. Entre direto na conta demonstração abaixo ou crie uma conta local sem código por e-mail.
              </div>
            )}

            {error && (
              <div
                className="px-3.5 py-2.5 rounded-xl text-xs font-medium border"
                style={{
                  backgroundColor: 'var(--expense-soft)',
                  borderColor: 'rgba(244,63,94,0.28)',
                  color: 'var(--expense)',
                }}
              >
                {error}
              </div>
            )}

            {info && (
              <div
                className="px-3.5 py-2.5 rounded-xl text-xs font-medium border"
                style={{
                  backgroundColor: 'var(--income-soft)',
                  borderColor: 'rgba(52,211,153,0.3)',
                  color: 'var(--income)',
                }}
              >
                {info}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'verify' ? (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Código de verificação (6 dígitos)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      required
                      autoFocus
                      value={otpToken}
                      onChange={(e) => setOtpToken(e.target.value.replace(/\D/g, ''))}
                      placeholder="000000"
                      className="viora-input w-full px-4 py-3 text-center font-display text-2xl font-bold tracking-[0.4em] tabular-nums"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || otpToken.length < 6}
                    className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-opacity hover:opacity-95 disabled:opacity-55 cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  >
                    {submitting ? <Loader2 size={16} className="animate-spin" /> : 'Confirmar código e entrar'}
                  </button>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={submitting}
                      className="font-medium cursor-pointer hover:underline"
                      style={{ color: 'var(--accent-secondary)' }}
                    >
                      Reenviar código
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                        setInfo(null);
                      }}
                      className="cursor-pointer hover:underline"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Voltar ao login
                    </button>
                  </div>
                </>
              ) : (
                <>
              {mode === 'register' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Nome completo
                  </label>
                  <div className="relative">
                    <User
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Como prefere ser chamado?"
                      className="viora-input w-full pl-10 pr-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  E-mail
                </label>
                <div className="relative">
                  <Mail
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                    className="viora-input w-full pl-10 pr-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Senha
                </label>
                <div className="relative">
                  <Lock
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="viora-input w-full pl-10 pr-10 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Confirmar senha
                    </label>
                    <div className="relative">
                      <Lock
                        size={16}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2"
                        style={{ color: 'var(--text-muted)' }}
                      />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repita sua senha"
                        className="viora-input w-full pl-10 pr-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  {/* Consentimento obrigatório LGPD */}
                  <label
                    className="flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer select-none text-[11.5px] leading-snug"
                    style={{
                      backgroundColor: 'var(--bg-muted)',
                      borderColor: acceptedLgpd ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={acceptedLgpd}
                      onChange={(e) => setAcceptedLgpd(e.target.checked)}
                      className="mt-0.5 accent-violet-500 rounded cursor-pointer shrink-0"
                    />
                    <span>
                      Li e concordo com os{' '}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setLegalTab('terms');
                          setLegalModalOpen(true);
                        }}
                        className="font-semibold underline cursor-pointer"
                        style={{ color: 'var(--accent-secondary)' }}
                      >
                        Termos de Uso
                      </button>{' '}
                      e a{' '}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setLegalTab('privacy');
                          setLegalModalOpen(true);
                        }}
                        className="font-semibold underline cursor-pointer"
                        style={{ color: 'var(--accent-secondary)' }}
                      >
                        Política de Privacidade (LGPD)
                      </button>
                      . Meus dados são isolados e privados.
                    </span>
                  </label>
                </>
              )}

              <button
                type="submit"
                disabled={submitting || (mode === 'register' && !acceptedLgpd)}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-opacity hover:opacity-95 disabled:opacity-55 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                {submitting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <>
                    {mode === 'login' ? 'Entrar no Viora' : 'Criar minha conta'}
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
                </>
              )}
            </form>

            {(import.meta.env.DEV || !isCloudMode) && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-subtle)' }} />
                  <span>ou valide agora</span>
                  <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-subtle)' }} />
                </div>
                <button
                  type="button"
                  onClick={enterDemo}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-colors hover:border-[var(--accent-primary)] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-muted)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Sparkles size={14} style={{ color: 'var(--accent-secondary)' }} />
                  Entrar em modo demonstração (acesso imediato)
                </button>
              </div>
            )}

            <div className="space-y-2 pt-1">
              {isCloudMode && (
                <div className="flex items-center justify-center gap-1.5 text-[11px]" style={{ color: 'var(--income)' }}>
                  <ShieldCheck size={13} />
                  <span>Dados isolados por conta (RLS) · Protegido pela LGPD</span>
                </div>
              )}
              <div className="flex items-center justify-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setLegalTab('privacy');
                    setLegalModalOpen(true);
                  }}
                  className="hover:underline cursor-pointer"
                >
                  Política de Privacidade (LGPD)
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => {
                    setLegalTab('terms');
                    setLegalModalOpen(true);
                  }}
                  className="hover:underline cursor-pointer"
                >
                  Termos de Uso
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <LegalModal
        open={legalModalOpen}
        tab={legalTab}
        onChangeTab={setLegalTab}
        onClose={() => setLegalModalOpen(false)}
      />
    </div>
  );
};
