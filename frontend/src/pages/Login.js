import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Monitor, UserPlus, Lock, Mail, User, KeyRound, Shield, Eye, EyeOff, Building2 } from 'lucide-react';
import { toast } from 'sonner';
import api from '../utils/api';
import { getTenantSubdomain } from '../utils/tenant';
import { AnimatedBrandLogo } from '../components/AnimatedBrandLogo';

export const Login = () => {
  const [searchParams] = useSearchParams();
  const inviteCode = searchParams.get('invite');

  const [isLogin, setIsLogin] = useState(!inviteCode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [invitationCode, setInvitationCode] = useState(inviteCode || '');
  const [loading, setLoading] = useState(false);
  const [isOpenRegistration, setIsOpenRegistration] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [inviteValid, setInviteValid] = useState(false);
  const [checkingInvite, setCheckingInvite] = useState(!!inviteCode);
  const [rememberMe, setRememberMe] = useState(false);
  const [tenantOrg, setTenantOrg] = useState(null);
  
  const { login, register, logout } = useAuth();
  const navigate = useNavigate();

  // Load remembered credentials
  useEffect(() => {
    const savedEmail = localStorage.getItem('remember_email');
    const savedPassword = localStorage.getItem('remember_password');
    if (savedEmail && savedPassword) {
      setEmail(savedEmail);
      setPassword(savedPassword);
      setRememberMe(true);
    }
  }, []);

  // Check if open registration is available (first user)
  useEffect(() => {
    const checkRegistration = async () => {
      try {
        const response = await api.get('/auth/check-registration-open');
        setIsOpenRegistration(response.data.open);
      } catch (error) {
        console.error('Error checking registration status');
      }
    };
    checkRegistration();
  }, []);

  // Resolve tenant organization from subdomain if present (e.g. sushihan.smr.onl or ?org=sushihan)
  useEffect(() => {
    const sub = getTenantSubdomain();
    if (sub) {
      api.get(`/organizations/public/resolve?subdomain=${encodeURIComponent(sub)}`)
        .then(res => {
          if (res.data) {
            setTenantOrg(res.data);
          }
        })
        .catch(err => console.error('Could not resolve tenant organization', err));
    }
  }, []);

  // Validate invitation code from URL
  useEffect(() => {
    if (inviteCode) {
      const validateInvite = async () => {
        try {
          await api.get(`/invitations/validate/${inviteCode}`);
          setInviteValid(true);
          setIsLogin(false);
        } catch (error) {
          toast.error('Codul de invitație este invalid sau expirat');
          setInviteValid(false);
        } finally {
          setCheckingInvite(false);
        }
      };
      validateInvite();
    }
  }, [inviteCode]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setLoginError('');

    try {
      if (isLogin) {
        const loggedUser = await login(email, password);

        // If accessed via a specific tenant subdomain, check that the user belongs to this tenant or is super admin
        if (tenantOrg && tenantOrg.id !== 'default_sushimaster' && !loggedUser.is_super_admin && loggedUser.organization_id !== tenantOrg.id) {
          logout();
          const msg = `Acest cont nu aparține organizației ${tenantOrg.name}.`;
          toast.error(msg);
          setLoginError(msg);
          setLoading(false);
          return;
        }
        
        if (rememberMe) {
          localStorage.setItem('remember_email', email);
          localStorage.setItem('remember_password', password);
        } else {
          localStorage.removeItem('remember_email');
          localStorage.removeItem('remember_password');
        }
        
        toast.success('Autentificare reușită!');
      } else {
        // For registration, check if invitation code is needed
        if (!isOpenRegistration && !invitationCode) {
          toast.error('Codul de invitație este obligatoriu');
          setLoading(false);
          return;
        }
        await register(email, password, fullName, invitationCode || null);
        toast.success(isOpenRegistration ? 'Cont Super Admin creat cu succes!' : 'Cont creat cu succes!');
      }
      window.location.href = '/dashboard';
    } catch (error) {
      const msg = error.response?.data?.detail || 'A apărut o eroare';
      setLoginError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const canRegister = isOpenRegistration || inviteValid || invitationCode;

  if (checkingInvite) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 relative overflow-hidden">
        <div className="fixed inset-0 z-0 bg-slate-950/85" />
        <div className="relative z-10 glass-card p-8 text-center login-card-enter">
          <div className="spinner w-8 h-8 mx-auto mb-4"></div>
          <p className="text-slate-600 dark:text-slate-300">Se verifică invitația...</p>
        </div>
      </div>
    );
  }

  return (
    <div 
      className="min-h-screen w-full flex items-center justify-center p-6 relative overflow-hidden" 
      data-testid="login-page"
    >
      {/* Background Image & Living Aurora Depth Layers */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat login-bg-drift"
          style={{ backgroundImage: 'url("/images/restaurant_kiosk.png")', filter: 'blur(5px)' }}
        />
        <div className="absolute inset-0 bg-slate-950/45" />

        {/* Flowing aurora glow clouds */}
        <div className="login-orb-a absolute -top-28 -left-24 w-[34rem] h-[34rem] rounded-full bg-rose-500/35 blur-[92px] mix-blend-screen" />
        <div className="login-orb-b absolute -bottom-28 -right-24 w-[32rem] h-[32rem] rounded-full bg-indigo-500/35 blur-[92px] mix-blend-screen" />
        <div className="login-orb-c absolute top-1/3 left-1/3 w-[24rem] h-[24rem] rounded-full bg-orange-400/20 blur-[88px] mix-blend-screen" />

        {/* Subtle floating Smart Display glass tiles in background depth */}
        <div
          className="login-float-tile hidden sm:block absolute top-[14%] left-[8%] w-40 h-24 rounded-2xl border border-white/20 bg-white/10 backdrop-blur-sm shadow-lg"
          style={{ animationDelay: '-1.5s', animationDuration: '9s' }}
        />
        <div
          className="login-float-tile hidden sm:block absolute bottom-[16%] left-[12%] w-32 h-20 rounded-2xl border border-rose-300/25 bg-rose-400/10 backdrop-blur-sm shadow-lg"
          style={{ animationDelay: '-4s', animationDuration: '11s' }}
        />
        <div
          className="login-float-tile hidden sm:block absolute top-[18%] right-[9%] w-44 h-28 rounded-2xl border border-white/20 bg-white/10 backdrop-blur-sm shadow-lg"
          style={{ animationDelay: '-2.5s', animationDuration: '10s' }}
        />
        <div
          className="login-float-tile hidden sm:block absolute bottom-[14%] right-[11%] w-36 h-24 rounded-2xl border border-indigo-300/25 bg-indigo-400/10 backdrop-blur-sm shadow-lg"
          style={{ animationDelay: '-6s', animationDuration: '12s' }}
        />
      </div>

      <div className="w-full max-w-md relative z-10 login-card-enter">
        {/* Animated specular rim border around frosted window */}
        <div className="relative overflow-hidden rounded-[2.6rem] p-[1.5px] shadow-[0_32px_90px_rgba(0,0,0,0.42)] transition-shadow duration-700 hover:shadow-[0_38px_100px_rgba(0,0,0,0.52)]">
          <div aria-hidden="true" className="login-border-orbit pointer-events-none" />
          <div className="relative overflow-hidden bg-white/95 backdrop-blur-3xl rounded-[2.5rem] p-8">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-95"
            />
            <div
              className="flex flex-col justify-center items-center pt-2 mb-8 login-field-reveal"
              style={{ animationDelay: '60ms' }}
            >
            {tenantOrg && tenantOrg.id !== 'default_sushimaster' ? (
              <>
                <div className="brand-logo-wrap w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 font-bold text-2xl shadow-sm mb-3">
                  {tenantOrg.name.slice(0, 2).toUpperCase()}
                </div>
                <h2 className="text-2xl font-black text-slate-800 tracking-tight">
                  {tenantOrg.name}
                </h2>
                <span className="text-xs font-semibold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-100 mt-1">
                  Panou Client Dedicat
                </span>
              </>
            ) : (
              <AnimatedBrandLogo variant="login" forceLight />
            )}
          </div>

          {/* Show badge for first user registration */}
          {!isLogin && isOpenRegistration && (
            <div className="mb-6 p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-2 animate-in">
              <Shield className="w-5 h-5 text-amber-600" />
              <span className="text-sm text-amber-700">
                Primul cont va fi <strong>Super Admin</strong>
              </span>
            </div>
          )}

          {/* Show invite badge */}
          {!isLogin && inviteValid && (
            <div className="mb-6 p-3 bg-green-50 border border-green-200 rounded-2xl flex items-center gap-2 animate-in">
              <KeyRound className="w-5 h-5 text-green-600" />
              <span className="text-sm text-green-700">
                Invitație validă - puteți crea contul
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isLogin && (
              <div className="animate-in">
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  <User className="w-4 h-4 inline mr-1" />
                  Nume complet
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-slate-50/85 focus:bg-white text-slate-900 rounded-2xl px-4 py-3 border border-slate-200 focus:border-[#1e293b] focus:ring-1 focus:ring-[#1e293b] focus:shadow-sm outline-none transition-all duration-300"
                  placeholder="Ionescu Adrian"
                  required={!isLogin}
                  data-testid="fullname-input"
                />
              </div>
            )}

            <div className="login-field-reveal" style={{ animationDelay: '120ms' }}>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                <Mail className="w-4 h-4 inline mr-1" />
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-slate-50/85 focus:bg-white text-slate-900 rounded-2xl px-4 py-3 border border-slate-200 focus:border-[#1e293b] focus:ring-1 focus:ring-[#1e293b] focus:shadow-sm outline-none transition-all duration-300"
                placeholder={tenantOrg && tenantOrg.id !== 'default_sushimaster' ? `utilizator@${tenantOrg.id}.ro` : "admin@sushimaster.ro"}
                required
                data-testid="email-input"
              />
            </div>

            <div className="login-field-reveal" style={{ animationDelay: '170ms' }}>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                <Lock className="w-4 h-4 inline mr-1" />
                Parolă
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-50/85 focus:bg-white text-slate-900 rounded-2xl px-4 py-3 pr-12 border border-slate-200 focus:border-[#1e293b] focus:ring-1 focus:ring-[#1e293b] focus:shadow-sm outline-none transition-all duration-300"
                  placeholder="••••••••"
                  required
                  data-testid="password-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors"
                  tabIndex={-1}
                  data-testid="toggle-password-visibility"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {isLogin && (
              <div className="flex items-center justify-between login-field-reveal" style={{ animationDelay: '220ms' }}>
                <label className="flex items-center gap-2 cursor-pointer group">
                  <div className="relative flex items-center">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="sr-only"
                    />
                    <div className={`w-5 h-5 rounded border-2 transition-all duration-200 ${rememberMe ? 'bg-[#1e293b] border-[#1e293b] scale-100' : 'bg-white border-slate-300 group-hover:border-[#1e293b]'}`}>
                      {rememberMe && (
                        <svg className="w-full h-full text-white p-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="4">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                  </div>
                  <span className="text-sm font-medium text-slate-600 group-hover:text-slate-900 transition-colors">
                    Memorează parola
                  </span>
                </label>
                
                <Link
                  to="/forgot-password"
                  className="text-sm text-slate-600 hover:text-slate-900 font-semibold transition-colors"
                >
                  Ai uitat parola?
                </Link>
              </div>
            )}

            {/* Invitation code field - only shown when registering and not first user */}
            {!isLogin && !isOpenRegistration && !inviteCode && (
              <div className="animate-in">
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  <KeyRound className="w-4 h-4 inline mr-1" />
                  Cod de invitație
                </label>
                <input
                  type="text"
                  value={invitationCode}
                  onChange={(e) => setInvitationCode(e.target.value)}
                  className="w-full bg-slate-50/85 focus:bg-white text-slate-900 rounded-2xl px-4 py-3 border border-slate-200 focus:border-[#1e293b] focus:ring-1 focus:ring-[#1e293b] focus:shadow-sm outline-none transition-all duration-300"
                  placeholder="Introduceți codul primit"
                  required
                  data-testid="invitation-code-input"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Solicitați un cod de invitație de la administratorul sistemului
                </p>
              </div>
            )}

            {loginError && (
              <div className="p-3 bg-brand-50 border border-brand-200 rounded-2xl text-sm text-brand-700 flex items-center gap-2 animate-in">
                <Lock className="w-4 h-4 text-brand-500 flex-shrink-0" />
                {loginError}
              </div>
            )}

            <div className="login-field-reveal" style={{ animationDelay: '270ms' }}>
              <button
                type="submit"
                disabled={loading || (!isLogin && !canRegister)}
                className="login-submit-btn w-full bg-[#1e293b] hover:bg-[#0f172a] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.985] text-white font-bold py-4 rounded-full shadow-lg shadow-slate-900/25 hover:shadow-xl hover:shadow-slate-900/30 transition-all duration-300 flex items-center justify-center gap-2 mt-6 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                data-testid="submit-button"
              >
                {loading ? (
                  <div className="flex items-center justify-center gap-2">
                    <div className="spinner w-5 h-5 border-white"></div>
                    Se procesează...
                  </div>
                ) : (
                  <span className="flex items-center justify-center gap-2">
                    {isLogin ? (
                      <>
                        <Lock className="w-4 h-4" />
                        Autentificare
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        Creare cont
                      </>
                    )}
                  </span>
                )}
              </button>
            </div>
          </form>

          <div className="mt-8 text-center login-field-reveal" style={{ animationDelay: '320ms' }}>
            {isLogin ? (
              <button
                onClick={() => setIsLogin(false)}
                className="text-slate-500 hover:text-slate-800 font-medium transition-colors"
                data-testid="toggle-auth-mode"
              >
                {isOpenRegistration ? 'Creează primul cont (Super Admin)' : 'Ai un cod de invitație?'}
              </button>
            ) : (
              <button
                onClick={() => setIsLogin(true)}
                className="text-slate-500 hover:text-slate-800 font-medium transition-colors"
                data-testid="toggle-auth-mode"
              >
                Ai deja cont? Autentifică-te
              </button>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
