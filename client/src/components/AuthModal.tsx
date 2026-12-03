import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { TermsModal } from './TermsModal';
import { LogoMark } from './LogoMark';
import './AuthModal.css';

export const AuthModal: React.FC = () => {
  const { t } = useTranslation();
  const { isAuthModalOpen, authModalView, openAuthModal, closeAuthModal, signInWithOtp, verify, resendOtp, user, signInWithOAuth } = useAuth();

  const [authEmail, setAuthEmail] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsModalType, setTermsModalType] = useState<'terms' | 'privacy' | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [verifyOtp, setVerifyOtp] = useState('');
  const [otpValues, setOtpValues] = useState<string[]>(Array(6).fill(''));
  const otpInputRefs = React.useRef<(HTMLInputElement | null)[]>([]);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState('');

  if (!isAuthModalOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).classList.contains('auth-modal-backdrop')) {
      closeAuthModal();
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!authEmail) {
      setError(t('auth.errEmail'));
      return;
    }

    if (!termsAccepted) {
      setError(t('auth.errTerms'));
      return;
    }

    setLoading(true);
    try {
      await signInWithOtp(authEmail);
      openAuthModal('verify_email');
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t('auth.errGeneric'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    if (value.length > 1) {
      const pasted = value.slice(0, 6).split('');
      const newOtp = [...otpValues];
      for (let i = 0; i < pasted.length; i++) {
        if (index + i < 6) newOtp[index + i] = pasted[i];
      }
      setOtpValues(newOtp);
      setVerifyOtp(newOtp.join(''));

      const nextFocus = Math.min(index + pasted.length, 5);
      otpInputRefs.current[nextFocus]?.focus();
      return;
    }

    const newOtp = [...otpValues];
    newOtp[index] = value;
    setOtpValues(newOtp);
    setVerifyOtp(newOtp.join(''));

    if (value !== '' && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpValues[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (verifyOtp.length !== 6) {
      setError(t('auth.errOtp'));
      return;
    }

    setLoading(true);
    try {
      await verify(authEmail || user?.email || '', verifyOtp, 'email');
      closeAuthModal();
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message);
      else setError(t('auth.errInvalidOtp'));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    const emailToVerify = authEmail || user?.email;
    if (!emailToVerify) {
      setError(t('auth.errNoEmail'));
      return;
    }

    setError('');
    setMessage('');
    setResending(true);
    try {
      await resendOtp(emailToVerify);
      setMessage(t('auth.msgResent'));
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message);
      else setError(t('auth.errResend'));
    } finally {
      setResending(false);
    }
  };

  const isVerify = authModalView === 'verify_email';
  const sentTo = authEmail || user?.email || '';

  return (
    <div className="auth-modal-backdrop" onClick={handleBackdropClick}>
      <div className="auth-modal-container" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
        <div className="auth-modal-banner">
          <div className="banner-content">
            <h2>{t('auth.bannerTitle1')}<br />{t('auth.bannerTitle2')}</h2>
            <p>{t('auth.bannerDesc')}</p>
          </div>
        </div>

        <div className="auth-modal-content">
          <button type="button" className="auth-modal-close" onClick={closeAuthModal} aria-label={t('chiangDaoMap.close')}>
            <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>

          <div className="auth-modal-header">
            <div className="auth-logo">
              <LogoMark className="logo-mark" />
              <span>PAKJAI</span>
            </div>
            <h1 id="auth-modal-title">{isVerify ? t('auth.titleVerify') : t('auth.titleAuth')}</h1>
            {isVerify ? (
              <p>
                {t('auth.otpPrompt')} <strong>{sentTo}</strong>
              </p>
            ) : (
              <p>{t('auth.subtitle')}</p>
            )}
          </div>

          <div className="auth-modal-body">
            {error && <div className="auth-modal-error" role="alert">{error}</div>}

            {!isVerify && (
              <form onSubmit={handleEmailSubmit} id="modal-unified-form" noValidate>
                <div className="form-group">
                  <label htmlFor="modal-auth-email">{t('auth.emailLabel')}</label>
                  <input
                    id="modal-auth-email"
                    type="email"
                    autoComplete="email"
                    className={`form-input ${error ? 'input-error' : ''}`}
                    placeholder={t('auth.emailPlaceholder')}
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                  />
                </div>

                <div className="auth-terms">
                  <input
                    type="checkbox"
                    id="modal-register-terms"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                  />
                  <label htmlFor="modal-register-terms">
                    {t('auth.agreePrefix')}{' '}
                    <button type="button" className="auth-link" onClick={(e) => { e.preventDefault(); setTermsModalType('terms'); }}>{t('auth.terms')}</button>{' '}
                    {t('auth.and')}{' '}
                    <button type="button" className="auth-link" onClick={(e) => { e.preventDefault(); setTermsModalType('privacy'); }}>{t('auth.privacy')}</button>
                  </label>
                </div>

                <button type="submit" className="auth-submit-btn" disabled={loading}>
                  {loading ? t('auth.sendingCode') : t('auth.continueEmail')}
                </button>

                <div className="auth-modal-divider">
                  <span>{t('auth.or')}</span>
                </div>

                <div className="social-login-container">
                  <button type="button" className="social-btn" onClick={() => signInWithOAuth('google')} disabled={loading}>
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                    {t('auth.continueGoogle')}
                  </button>
                </div>
              </form>
            )}

            {isVerify && (
              <form onSubmit={handleVerifySubmit} id="modal-verify-form">
                {message && <div className="auth-modal-notice" role="status">{message}</div>}
                <fieldset className="auth-otp">
                  <legend className="visually-hidden">{t('auth.otpLabel')}</legend>
                  {otpValues.map((digit, index) => (
                    <input
                      key={index}
                      type="text"
                      inputMode="numeric"
                      autoComplete={index === 0 ? 'one-time-code' : 'off'}
                      maxLength={index === 0 ? 6 : 1}
                      aria-label={`${t('auth.otpLabel')} ${index + 1}`}
                      value={digit}
                      ref={(el) => { otpInputRefs.current[index] = el; }}
                      onChange={(e) => handleOtpChange(index, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(index, e)}
                      onFocus={(e) => e.target.select()}
                    />
                  ))}
                </fieldset>
                <button type="submit" className="auth-submit-btn" disabled={loading}>
                  {loading ? t('auth.verifying') : t('auth.verifySignIn')}
                </button>
                <button type="button" className="auth-resend" onClick={handleResend} disabled={resending || loading}>
                  {resending ? t('auth.resending') : t('auth.resendPrompt')}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <TermsModal
        isOpen={termsModalType !== null}
        type={termsModalType}
        onClose={() => setTermsModalType(null)}
      />
    </div>
  );
};
