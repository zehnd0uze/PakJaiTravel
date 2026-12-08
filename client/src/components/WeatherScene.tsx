import React from 'react';
import { useTranslation } from 'react-i18next';
import { weatherCodeToKey, type ChiangDaoWeather } from '../hooks/useChiangDaoWeather';
import './WeatherScene.css';

export type Sky = 'clear' | 'cloudy' | 'mist' | 'rain';

/** which pastel scene of Doi Luang fits the weather right now */
export const skyFor = (code: number, mistChance?: ChiangDaoWeather['mistChance']): Sky => {
  if (code === 45 || code === 48) return 'mist';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  if (mistChance === 'high') return 'mist';
  if (code <= 1) return 'clear';
  return 'cloudy';
};

/** small line icon for a day in the forecast */
const DayIcon: React.FC<{ code: number }> = ({ code }) => {
  const sky = skyFor(code);
  const common = {
    viewBox: '0 0 24 24',
    width: 18,
    height: 18,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    className: `ws-day-icon ws-day-icon--${sky}`,
  };
  if (sky === 'clear') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
      </svg>
    );
  }
  if (sky === 'mist') {
    return (
      <svg {...common}>
        <path d="M4 9h16M3 13h18M6 17h12" />
      </svg>
    );
  }
  if (sky === 'rain') {
    return (
      <svg {...common}>
        <path d="M7 15a4 4 0 0 1-.6-7.96A5 5 0 0 1 16 7a3.5 3.5 0 0 1 1 6.86" />
        <path d="M9 17l-1 3M13 17l-1 3M17 16l-1 3" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M7 18a4 4 0 0 1-.6-7.96A5 5 0 0 1 16 10a3.5 3.5 0 0 1 .5 6.97L16 17H7z" />
    </svg>
  );
};

/**
 * Live Chiang Dao weather as a pastel risograph scene of Doi Luang that
 * changes with the sky (clear, cloudy, mist or rain), the temperature set
 * on the open sky, and a three-day forecast below.
 */
export const WeatherScene: React.FC<{ weather: ChiangDaoWeather }> = ({ weather }) => {
  const { t } = useTranslation();
  const sky = skyFor(weather.weatherCode, weather.mistChance);
  const mistKey = `weather.mist${weather.mistChance.charAt(0).toUpperCase()}${weather.mistChance.slice(1)}`;
  const dayLabel = (idx: number) => (idx === 0 ? t('weather.today') : idx === 1 ? t('weather.tomorrow') : t('weather.dayAfter'));

  return (
    <div className={`ws-card ws-card--${sky}`} role="group" aria-label={t('weather.liveLabel')}>
      <div className="ws-scene">
        <img className="ws-scene-img" src={`/art/weather-${sky}.webp`} alt="" width={720} height={309} decoding="async" />
        <div className="ws-scene-text">
          <span className="ws-live">
            <span className="ws-live-dot" aria-hidden="true" />
            {t('home.atmosphere.place')}
          </span>
          <strong className="ws-temp">
            {weather.temp}
            <span>°C</span>
          </strong>
        </div>
      </div>

      <div className="ws-body">
        <p className="ws-cond">
          <strong>{t(weatherCodeToKey(weather.weatherCode))}</strong>
          <span>{t('weather.humidity', { value: weather.humidity })}</span>
        </p>
        <p className={`ws-mist ws-mist--${weather.mistChance}`}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 18l5-8 3 4 3-6 7 10H3z" />
          </svg>
          {t(mistKey)}
        </p>

        {weather.daily.length > 0 && (
          <ul className="ws-forecast">
            {weather.daily.map((day, idx) => (
              <li key={day.date}>
                <span className="ws-day">{dayLabel(idx)}</span>
                <DayIcon code={day.weatherCode} />
                <span className="ws-temps">
                  <strong>{day.tempMax}°</strong>
                  <span>{day.tempMin}°</span>
                </span>
                <span className={`ws-rain${day.rainProb >= 30 ? ' is-wet' : ''}`}>
                  {t('weather.rainChance', { value: day.rainProb })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default WeatherScene;
