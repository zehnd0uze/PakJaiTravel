import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './Footer.css';
import { LogoMark } from './LogoMark';

export const Footer: React.FC = () => {
  const { t } = useTranslation();

  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand-group">
          <Link to="/" className="footer-logo">
            <LogoMark className="footer-logo-mark" />
            <span>PAKJAI</span>
          </Link>
          <span className="footer-sep" aria-hidden="true">·</span>
          <p className="footer-desc">{t('home.footer.tagline')}</p>
        </div>

        <nav className="footer-links" aria-label="Footer navigation">
          <Link to="/">{t('home.footer.home')}</Link>
          <Link to="/hotels">{t('home.footer.stays')}</Link>
          <Link to="/community">{t('home.footer.journal')}</Link>
          <Link to="/become-host">{t('home.footer.host')}</Link>
          <Link to="/privacy">{t('home.footer.privacy')}</Link>
          <Link to="/terms">{t('home.footer.terms')}</Link>
        </nav>

        <div className="footer-copy">
          &copy; {new Date().getFullYear()} PakJai
        </div>
      </div>
    </footer>
  );
};
