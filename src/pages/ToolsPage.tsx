import { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, AudioLines, FlaskConical, Music2 } from 'lucide-react';
import MusicPlayer from '../components/music/MusicPlayer';
import NbsConverter from '../components/tools/NbsConverter';
import AudioToNbsConverter from '../components/tools/AudioToNbsConverter';

type ToolTab = 'player' | 'converter' | 'audio';

const ToolsPage = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab: ToolTab = tabParam === 'converter' || tabParam === 'audio' ? tabParam : 'player';

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const selectTab = (tab: ToolTab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'player') {
      next.delete('tab');
    } else {
      next.set('tab', tab);
    }
    setSearchParams(next, { replace: true });
  };

  const tabs: Array<{ id: ToolTab; label: string; icon: typeof Music2 }> = [
    { id: 'player', label: t('tools.playerTab'), icon: Music2 },
    { id: 'converter', label: t('tools.converterTab'), icon: ArrowLeftRight },
    { id: 'audio', label: t('tools.audioTab'), icon: AudioLines },
  ];

  return (
    <div className="pt-16 min-h-screen bg-[var(--bg)]/70 transition-colors duration-300">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
        <div className="text-center mb-6 sm:mb-8">
          <h1 className="text-3xl sm:text-4xl font-bold text-[var(--text-1)] mb-3">
            {t('tools.title')}
          </h1>
          <p className="text-[var(--text-2)] max-w-2xl mx-auto">{t('tools.subtitle')}</p>
        </div>

        <div className="mx-auto mb-6 max-w-3xl rounded-xl border border-[var(--divider)]/40 bg-[var(--bg-alt)]/50 px-4 py-3 text-sm text-[var(--text-2)] flex items-start gap-2.5">
          <FlaskConical size={16} className="mt-0.5 shrink-0 text-[var(--brand)]" />
          <p className="leading-relaxed">
            {t('tools.experimental')}{' '}
            <a
              href="https://github.com/ZalithLauncher/ZalithWebsite"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--brand)] hover:underline"
            >
              {t('tools.experimentalLink')}
            </a>
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t('tools.title')}
          className="flex flex-wrap items-center justify-center gap-2 mb-8"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tool-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`tool-panel-${tab.id}`}
                onClick={() => selectTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${
                  active
                    ? 'border-[var(--brand)] bg-[var(--bg-alt)] text-[var(--brand)]'
                    : 'border-[var(--divider)]/40 text-[var(--text-2)] hover:bg-[var(--bg-alt)]/60 hover:text-[var(--text-1)]'
                }`}
              >
                <Icon size={17} />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div
          id={`tool-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tool-tab-${activeTab}`}
        >
          {activeTab === 'player' ? (
            <>
              <MusicPlayer />
              <section className="mt-8 sm:mt-10 rounded-2xl border border-[var(--divider)]/30 bg-[var(--bg)]/70 backdrop-blur-md p-5 sm:p-6">
                <h2 className="text-lg font-bold text-[var(--text-1)] mb-3">
                  {t('music.aboutTitle')}
                </h2>
                <ul className="space-y-2 text-sm text-[var(--text-2)] leading-relaxed list-disc pl-5">
                  <li>{t('music.about1')}</li>
                  <li>{t('music.about2')}</li>
                  <li>{t('music.about3')}</li>
                </ul>
                <p className="mt-4 text-xs text-[var(--text-2)] opacity-80">
                  {t('music.attribution')}
                </p>
              </section>
            </>
          ) : activeTab === 'converter' ? (
            <NbsConverter />
          ) : (
            <AudioToNbsConverter />
          )}
        </div>
      </div>
    </div>
  );
};

export default ToolsPage;
