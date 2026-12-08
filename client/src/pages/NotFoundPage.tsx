import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyArt } from '../components/EmptyArt';
import './NotFoundPage.css';

export const NotFoundPage: React.FC = () => {
  const { t } = useTranslation();

  useEffect(() => {
    const previous = document.title;
    document.title = `${t('notFound.title')} · PakJaiTravel`;
    return () => {
      document.title = previous;
    };
  }, [t]);

  return (
    <div className="notfound-page">
      <div className="notfound-card">
        <EmptyArt name="not-found" mist />
        <h1>{t('notFound.title')}</h1>
        <p>{t('notFound.body')}</p>
        <div className="notfound-actions">
          <Link to="/" className="notfound-btn notfound-btn--primary">{t('notFound.home')}</Link>
          <Link to="/hotels" className="notfound-btn">{t('notFound.stays')}</Link>
        </div>
      </div>
    </div>
  );
};

export default NotFoundPage;
