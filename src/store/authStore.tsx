import React, { createContext, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { generateId } from '../utils/formatters';

export interface VioraUser {
  id: string;
  name: string;
  email: string;
  avatarInitials: string;
  isDemo?: boolean;
  isCloud?: boolean;
  createdAt: string;
}

interface StoredUser extends VioraUser {
  passwordHash: string;
}

interface AuthResult {
  ok: boolean;
  error?: string;
  info?: string;
  needsEmailVerification?: boolean;
}

interface AuthContextValue {
  user: VioraUser | null;
  authLoading: boolean;
  isCloudMode: boolean;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (name: string, email: string, password: string) => Promise<AuthResult>;
  verifyEmailToken: (email: string, token: string) => Promise<AuthResult>;
  resendVerificationEmail: (email: string) => Promise<AuthResult>;
  enterDemo: () => void;
  logout: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

const USERS_KEY = 'viora_users_v1';
const SESSION_KEY = 'viora_session_v1';

function simpleHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return `vh_${Math.abs(hash).toString(36)}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [user, setUser] = useState<VioraUser | null>(() => {
    if (isSupabaseConfigured) return null;
    try {
      const saved = localStorage.getItem(SESSION_KEY);
      return saved ? (JSON.parse(saved) as VioraUser) : null;
    } catch {
      return null;
    }
  });

  // Subscribe to Supabase Auth session when configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    const mapSbUser = (sbUser: { id: string; email?: string; user_metadata?: Record<string, any>; created_at?: string }): VioraUser => {
      const name = String(sbUser.user_metadata?.full_name || sbUser.email?.split('@')[0] || 'Usuário');
      return {
        id: sbUser.id,
        name,
        email: sbUser.email || '',
        avatarInitials: getInitials(name),
        isCloud: true,
        createdAt: sbUser.created_at || new Date().toISOString(),
      };
    };

    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        setUser(mapSbUser(data.session.user));
      }
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const mapped = mapSbUser(session.user);
        setUser((prev) => (prev && prev.id === mapped.id && prev.email === mapped.email ? prev : mapped));
      } else {
        setUser((prev) => (prev?.isDemo ? prev : null));
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  // Local fallback persistence (dev/demo only)
  useEffect(() => {
    if (isSupabaseConfigured && !user?.isDemo) return;
    if (user) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }, [user]);

  const loadLocalUsers = (): StoredUser[] => {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      return raw ? (JSON.parse(raw) as StoredUser[]) : [];
    } catch {
      return [];
    }
  };

  const register = async (name: string, email: string, password: string): Promise<AuthResult> => {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) {
      return { ok: false, error: 'Informe seu nome completo.' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Informe um e-mail válido.' };
    }
    if (password.length < 6) {
      return { ok: false, error: 'A senha precisa ter pelo menos 6 caracteres.' };
    }

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: cleanName,
            lgpd_accepted_at: new Date().toISOString(),
            lgpd_version: '1.0',
          },
        },
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      if (data.user && !data.session) {
        return {
          ok: true,
          needsEmailVerification: true,
          info: 'Enviamos um código de verificação para o seu e-mail. Digite-o abaixo para ativar sua conta.',
        };
      }
      return { ok: true };
    }

    // Local development fallback
    const users = loadLocalUsers();
    if (users.some((u) => u.email === cleanEmail)) {
      return { ok: false, error: 'Já existe uma conta cadastrada com este e-mail.' };
    }

    const newUser: StoredUser = {
      id: generateId('usr'),
      name: cleanName,
      email: cleanEmail,
      avatarInitials: getInitials(cleanName),
      passwordHash: simpleHash(password),
      createdAt: new Date().toISOString(),
    };

    localStorage.setItem(USERS_KEY, JSON.stringify([...users, newUser]));
    const { passwordHash: _, ...publicUser } = newUser;
    setUser(publicUser);
    return { ok: true };
  };

  const verifyEmailToken = async (email: string, token: string): Promise<AuthResult> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = token.trim();
    if (!cleanToken || cleanToken.length < 6) {
      return { ok: false, error: 'Digite o código de 6 dígitos enviado para seu e-mail.' };
    }
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Autenticação em nuvem não configurada.' };
    }
    const { error } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'signup',
    });
    if (error) {
      return { ok: false, error: 'Código inválido ou expirado. Tente novamente ou reenvie o código.' };
    }
    return { ok: true };
  };

  const resendVerificationEmail = async (email: string): Promise<AuthResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Autenticação em nuvem não configurada.' };
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true, info: 'Novo código enviado! Confira sua caixa de entrada e spam.' };
  };

  const login = async (email: string, password: string): Promise<AuthResult> => {
    const cleanEmail = email.trim().toLowerCase();

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes('email not confirmed')) {
          return {
            ok: false,
            needsEmailVerification: true,
            error: 'Seu e-mail ainda não foi confirmado. Digite o código que enviamos para seu e-mail.',
          };
        }
        return { ok: false, error: 'E-mail ou senha incorretos.' };
      }
      return { ok: true };
    }

    const users = loadLocalUsers();
    const found = users.find((u) => u.email === cleanEmail);
    if (!found || found.passwordHash !== simpleHash(password)) {
      return { ok: false, error: 'E-mail ou senha incorretos.' };
    }
    const { passwordHash: _, ...publicUser } = found;
    setUser(publicUser);
    return { ok: true };
  };

  const enterDemo = () => {
    setUser({
      id: 'demo_user',
      name: 'Conta Demonstração',
      email: 'demo@viora.app',
      avatarInitials: 'VD',
      isDemo: true,
      createdAt: new Date().toISOString(),
    });
  };

  const logout = async () => {
    if (isSupabaseConfigured && supabase && user?.isCloud) {
      await supabase.auth.signOut();
    }
    setUser(null);
  };

  const getAccessToken = async (): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        isCloudMode: isSupabaseConfigured,
        login,
        register,
        verifyEmailToken,
        resendVerificationEmail,
        enterDemo,
        logout,
        getAccessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
