import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CalendarClock,
  Check,
  ChevronDown,
  Download,
  Eye,
  Film,
  FileVideo,
  Globe,
  LayoutTemplate,
  Palette,
  Plus,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatProjectDateTime,
  type SavedProjectRecord,
} from '../engine/projectStorage';
import {
  formatArchiveSavings,
  type ArchivedProjectRecord,
} from '../engine/projectArchive';
import {
  TEMPLATE_CATEGORIES,
  VIDEO_PROJECT_TEMPLATES,
  filterProjectTemplates,
  type TemplateCategory,
} from '../engine/projectTemplates';
import {
  STUDIO_LANGUAGES,
  STUDIO_THEMES,
  formatStudioString,
  getStudioLanguageOption,
  getStudioStrings,
  getStudioThemeOption,
  type StudioLanguageId,
  type StudioThemeId,
} from '../engine/studioPreferences';
import { RornLogo } from './RornLogo';
import { TemplatePreviewModal } from './TemplatePreviewModal';
import type { WatermarkSettings } from '../engine/watermark';

interface HomeScreenProps {
  projects: SavedProjectRecord[];
  archivedProjects: ArchivedProjectRecord[];
  studioTheme: StudioThemeId;
  studioLanguage: StudioLanguageId;
  onChangeTheme: (themeId: StudioThemeId) => void;
  onChangeLanguage: (languageId: StudioLanguageId) => void;
  onCreateNew: () => void;
  onCreateFromTemplate: (templateId: string, customTitle?: string) => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onArchiveProject: (projectId: string) => { title: string; zipFilename: string; savingsLabel: string } | null;
  onRestoreArchivedProject: (projectId: string) => { title: string } | null;
  onDownloadArchivedZip: (projectId: string) => { zipFilename: string } | null;
  onDeleteArchivedProject: (projectId: string) => void;
  onImportArchivedZip: (file: File) => Promise<{ title: string }>;
  onOpenFormats: () => void;
  onOpenSettings?: () => void;
  showWatermark?: boolean;
  watermarkSettings?: WatermarkSettings;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  projects,
  archivedProjects,
  studioTheme,
  studioLanguage,
  onChangeTheme,
  onChangeLanguage,
  onCreateNew,
  onCreateFromTemplate,
  onOpenProject,
  onDeleteProject,
  onArchiveProject,
  onRestoreArchivedProject,
  onDownloadArchivedZip,
  onDeleteArchivedProject,
  onImportArchivedZip,
  onOpenFormats,
  onOpenSettings,
  showWatermark,
  watermarkSettings,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<TemplateCategory>('All');
  const [templateSearch, setTemplateSearch] = useState('');
  const [previewTemplateId, setPreviewTemplateId] = useState<string | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<'active' | 'archive'>('active');
  const [archiveNotice, setArchiveNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const importZipInputRef = useRef<HTMLInputElement>(null);
  const headerControlsRef = useRef<HTMLDivElement>(null);

  const t = useMemo(() => getStudioStrings(studioLanguage), [studioLanguage]);
  const activeLanguageOpt = useMemo(
    () => getStudioLanguageOption(studioLanguage),
    [studioLanguage]
  );
  const activeThemeOpt = useMemo(() => getStudioThemeOption(studioTheme), [studioTheme]);

  useEffect(() => {
    if (!themeMenuOpen && !languageMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        headerControlsRef.current &&
        !headerControlsRef.current.contains(e.target as Node)
      ) {
        setThemeMenuOpen(false);
        setLanguageMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setThemeMenuOpen(false);
        setLanguageMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [themeMenuOpen, languageMenuOpen]);

  const filteredTemplates = useMemo(
    () =>
      filterProjectTemplates(VIDEO_PROJECT_TEMPLATES, selectedCategory, templateSearch),
    [selectedCategory, templateSearch]
  );

  const scrollToTemplates = () => {
    const el = document.getElementById('project-templates-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleArchiveClick = (projectId: string) => {
    const res = onArchiveProject(projectId);
    if (res) {
      setArchiveNotice({
        kind: 'ok',
        text: `Archived "${res.title}" as ${res.zipFilename} (${res.savingsLabel}).`,
      });
    }
  };

  const handleRestoreClick = (projectId: string) => {
    const res = onRestoreArchivedProject(projectId);
    if (res) {
      setArchiveNotice({
        kind: 'ok',
        text: `Restored "${res.title}" from ZIP archive to your active workspace.`,
      });
      setWorkspaceTab('active');
    }
  };

  const handleDownloadClick = (projectId: string) => {
    const res = onDownloadArchivedZip(projectId);
    if (res) {
      setArchiveNotice({
        kind: 'ok',
        text: `Downloaded local backup ${res.zipFilename}.`,
      });
    }
  };

  const handleImportZipChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await onImportArchivedZip(file);
      setWorkspaceTab('archive');
      setArchiveNotice({
        kind: 'ok',
        text: `Imported "${res.title}" into Project Archive.`,
      });
    } catch (err) {
      setArchiveNotice({
        kind: 'err',
        text: (err as Error).message || 'Could not import project ZIP file.',
      });
    }
  };

  return (
    <div
      data-testid="rorn-home-screen"
      data-rorn-theme={studioTheme}
      dir={activeLanguageOpt.dir}
      lang={studioLanguage}
      style={{
        backgroundColor: activeThemeOpt.bgHex,
        color: activeThemeOpt.textPrimaryHex,
      }}
      className="min-h-[100dvh] w-full flex flex-col overflow-y-auto studio-scroll transition-colors duration-200"
    >
      {/* Top Header: Cool Animated RORN Logo + Visible Language Switcher, Theme Switcher, Formats & Settings */}
      <header
        style={{
          backgroundColor: activeThemeOpt.headerHex,
          borderColor: activeThemeOpt.borderColor,
        }}
        className="relative z-30 shrink-0 border-b backdrop-blur-md px-3 sm:px-8 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-4 flex-wrap"
      >
        <div className="flex items-center gap-3 min-w-0">
          <RornLogo size={36} animated />
          <div className="flex flex-col leading-none min-w-0">
            <span className="text-xl sm:text-2xl font-bold tracking-[0.22em] rorn-wordmark-cool">
              RORN
            </span>
            <span
              className="text-[10px] font-medium tracking-[0.14em] uppercase mt-0.5 truncate"
              style={{ color: activeThemeOpt.accentCyanHex }}
            >
              {t.studioWorkspace}
            </span>
          </div>
        </div>

        <div
          ref={headerControlsRef}
          className="flex flex-wrap items-center gap-2 justify-end"
        >
          {/* Language Switcher Button + 6-Language Dropdown */}
          <div className="relative">
            <button
              type="button"
              data-testid="home-language-btn"
              aria-haspopup="menu"
              aria-expanded={languageMenuOpen}
              aria-label={`${t.languageLabel}: ${activeLanguageOpt.nativeName}`}
              onClick={() => {
                setLanguageMenuOpen((open) => !open);
                setThemeMenuOpen(false);
              }}
              style={{
                backgroundColor: activeThemeOpt.cardHex,
                borderColor: languageMenuOpen
                  ? activeThemeOpt.accentCyanHex
                  : activeThemeOpt.borderColor,
                color: activeThemeOpt.textPrimaryHex,
              }}
              className="flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-2 text-xs font-medium hover:brightness-125 transition-all min-h-[38px] whitespace-nowrap shrink-0"
            >
              <Globe
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: activeThemeOpt.accentBlueHex }}
                aria-hidden="true"
              />
              <span
                style={{
                  backgroundColor: activeThemeOpt.accentBlueHex,
                  color: '#000000',
                }}
                className="text-[10px] font-mono-tabular font-extrabold px-1.5 py-0.5 rounded leading-none"
              >
                {activeLanguageOpt.badgeCode}
              </span>
              <span className="hidden md:inline font-semibold">
                {activeLanguageOpt.nativeName}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" aria-hidden="true" />
            </button>

            {languageMenuOpen && (
              <div
                role="menu"
                data-testid="home-language-menu"
                aria-label={t.appLanguageSection}
                style={{
                  backgroundColor: activeThemeOpt.surfaceHex,
                  borderColor: activeThemeOpt.accentCyanHex,
                  color: activeThemeOpt.textPrimaryHex,
                }}
                className="absolute end-0 top-full mt-2 w-56 rounded-xl border p-1.5 shadow-[0_18px_45px_rgba(0,0,0,0.85)] z-50 space-y-1"
              >
                <div
                  className="px-2.5 py-1 text-[10px] font-mono-tabular uppercase tracking-wider"
                  style={{ color: activeThemeOpt.textMutedHex }}
                >
                  {t.appLanguageSection}
                </div>
                {STUDIO_LANGUAGES.map((lang) => {
                  const selected = lang.id === studioLanguage;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      data-testid={`home-language-option-${lang.id}`}
                      onClick={() => {
                        onChangeLanguage(lang.id);
                        setLanguageMenuOpen(false);
                      }}
                      style={{
                        backgroundColor: selected ? activeThemeOpt.cardHex : 'transparent',
                        borderColor: selected ? activeThemeOpt.accentCyanHex : 'transparent',
                      }}
                      className="w-full rounded-lg border px-2.5 py-2 text-xs flex items-center justify-between gap-2 hover:bg-white/10 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          style={{
                            backgroundColor: selected
                              ? activeThemeOpt.accentCyanHex
                              : activeThemeOpt.cardHex,
                            color: selected ? '#000000' : activeThemeOpt.accentBlueHex,
                          }}
                          className="text-[10px] font-mono-tabular font-bold px-1.5 py-0.5 rounded"
                        >
                          {lang.badgeCode}
                        </span>
                        <span
                          className="font-semibold truncate"
                          style={{
                            color: selected
                              ? activeThemeOpt.accentCyanHex
                              : activeThemeOpt.textPrimaryHex,
                          }}
                        >
                          {lang.nativeName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {lang.dir === 'rtl' && (
                          <span className="text-[9px] font-mono-tabular px-1 py-0.5 rounded border border-cyan-400/40 text-cyan-300">
                            RTL
                          </span>
                        )}
                        {selected && (
                          <Check
                            className="w-3.5 h-3.5"
                            style={{ color: activeThemeOpt.accentCyanHex }}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Theme Switcher Button + 3-Theme Dropdown */}
          <div className="relative">
            <button
              type="button"
              data-testid="home-theme-btn"
              aria-haspopup="menu"
              aria-expanded={themeMenuOpen}
              aria-label={`${t.themeLabel}: ${t[activeThemeOpt.labelKey]}`}
              onClick={() => {
                setThemeMenuOpen((open) => !open);
                setLanguageMenuOpen(false);
              }}
              style={{
                backgroundColor: activeThemeOpt.cardHex,
                borderColor: themeMenuOpen
                  ? activeThemeOpt.accentCyanHex
                  : activeThemeOpt.borderColor,
                color: activeThemeOpt.textPrimaryHex,
              }}
              className="flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-2 text-xs font-medium hover:brightness-125 transition-all min-h-[38px] whitespace-nowrap shrink-0"
            >
              <Palette
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: activeThemeOpt.accentCyanHex }}
                aria-hidden="true"
              />
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/30 shrink-0"
                style={{ backgroundColor: activeThemeOpt.accentCyanHex }}
                aria-hidden="true"
              />
              <span className="font-semibold">{t[activeThemeOpt.labelKey]}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" aria-hidden="true" />
            </button>

            {themeMenuOpen && (
              <div
                role="menu"
                data-testid="home-theme-menu"
                aria-label={t.appThemeSection}
                style={{
                  backgroundColor: activeThemeOpt.surfaceHex,
                  borderColor: activeThemeOpt.accentCyanHex,
                  color: activeThemeOpt.textPrimaryHex,
                }}
                className="absolute end-0 top-full mt-2 w-64 rounded-xl border p-1.5 shadow-[0_18px_45px_rgba(0,0,0,0.85)] z-50 space-y-1"
              >
                <div
                  className="px-2.5 py-1 text-[10px] font-mono-tabular uppercase tracking-wider"
                  style={{ color: activeThemeOpt.textMutedHex }}
                >
                  {t.appThemeSection}
                </div>
                {STUDIO_THEMES.map((opt) => {
                  const selected = opt.id === studioTheme;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      data-testid={`home-theme-option-${opt.id}`}
                      onClick={() => {
                        onChangeTheme(opt.id);
                        setThemeMenuOpen(false);
                      }}
                      style={{
                        backgroundColor: selected ? opt.bgHex : 'transparent',
                        borderColor: selected ? opt.accentCyanHex : 'transparent',
                      }}
                      className="w-full rounded-lg border px-2.5 py-2 text-start flex items-center justify-between gap-2 hover:bg-white/10 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: opt.bgHex,
                            borderColor: opt.accentCyanHex,
                          }}
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: opt.accentCyanHex }}
                          />
                        </span>
                        <div className="min-w-0">
                          <div
                            className="text-xs font-bold truncate"
                            style={{
                              color: selected ? opt.accentCyanHex : opt.textPrimaryHex,
                            }}
                          >
                            {t[opt.labelKey]}
                          </div>
                          <div
                            className="text-[10px] truncate"
                            style={{ color: opt.textMutedHex }}
                          >
                            {t[opt.subtitleKey]}
                          </div>
                        </div>
                      </div>
                      {selected && (
                        <Check
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: opt.accentCyanHex }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenFormats}
            style={{
              backgroundColor: activeThemeOpt.cardHex,
              borderColor: activeThemeOpt.borderColor,
              color: activeThemeOpt.textPrimaryHex,
            }}
            className="flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-2 text-xs font-medium hover:brightness-125 transition-all min-h-[38px] whitespace-nowrap shrink-0"
          >
            <FileVideo
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: activeThemeOpt.accentBlueHex }}
              aria-hidden="true"
            />
            <span>{t.formats}</span>
          </button>

          {onOpenSettings && (
            <button
              type="button"
              data-testid="home-settings-btn"
              onClick={() => {
                setThemeMenuOpen(false);
                setLanguageMenuOpen(false);
                onOpenSettings();
              }}
              aria-label={t.studioSettingsTitle}
              title={t.studioSettingsTitle}
              style={{
                backgroundColor: activeThemeOpt.cardHex,
                borderColor: activeThemeOpt.accentCyanHex,
                color: activeThemeOpt.accentCyanHex,
              }}
              className="flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-2 text-xs font-semibold hover:brightness-125 transition-all min-h-[38px] whitespace-nowrap shrink-0"
            >
              <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.settings}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Home Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 flex flex-col gap-8">
        {/* Left-Center Hero Action Row with + NEW button */}
        <section
          style={{
            backgroundColor: activeThemeOpt.surfaceHex,
            borderColor: activeThemeOpt.borderColor,
          }}
          className="relative overflow-hidden rounded-2xl border p-6 sm:p-8 shadow-2xl"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-cyan-500/10 blur-3xl"
          />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-xl">
              <h1
                className="text-2xl sm:text-3xl font-bold tracking-tight"
                style={{ color: activeThemeOpt.textPrimaryHex }}
              >
                {t.heroTitle}
              </h1>
              <p className="mt-1.5 text-sm" style={{ color: activeThemeOpt.textMutedHex }}>
                {t.heroSubtitle}
              </p>

              {/* Prominent + NEW Button in Left/Center Zone */}
              <div className="mt-5 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  data-testid="home-new-project-btn"
                  onClick={onCreateNew}
                  aria-label={`+ ${t.newButton}`}
                  style={{
                    backgroundImage: `linear-gradient(90deg, ${activeThemeOpt.accentCyanHex}, ${activeThemeOpt.accentBlueHex})`,
                    color: '#000000',
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-sm sm:text-base font-bold tracking-wider shadow-[0_8px_30px_rgba(0,243,255,0.28)] hover:brightness-110 active:scale-[0.98] transition-all min-h-[48px] whitespace-nowrap shrink-0"
                >
                  <Plus className="w-5 h-5 stroke-[2.75]" aria-hidden="true" />
                  <span>{t.newButton}</span>
                </button>

                <button
                  type="button"
                  onClick={scrollToTemplates}
                  data-testid="home-browse-templates-btn"
                  style={{
                    backgroundColor: activeThemeOpt.cardHex,
                    borderColor: activeThemeOpt.borderColor,
                    color: activeThemeOpt.textPrimaryHex,
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border px-5 py-3.5 text-sm font-semibold hover:brightness-125 transition-colors min-h-[48px] whitespace-nowrap shrink-0"
                >
                  <LayoutTemplate
                    className="w-4 h-4"
                    style={{ color: activeThemeOpt.accentCyanHex }}
                    aria-hidden="true"
                  />
                  <span>
                    {t.templatesLabel} ({VIDEO_PROJECT_TEMPLATES.length})
                  </span>
                </button>

                <span
                  className="text-xs font-mono-tabular"
                  style={{ color: activeThemeOpt.textMutedHex }}
                >
                  {formatStudioString(t.activeArchivedStats, {
                    active: projects.length,
                    archived: archivedProjects.length,
                  })}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Project Templates Library */}
        <section
          id="project-templates-section"
          data-testid="project-templates-section"
          aria-labelledby="project-templates-heading"
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div>
              <h2
                id="project-templates-heading"
                className="text-base sm:text-lg font-semibold tracking-tight"
                style={{ color: activeThemeOpt.textPrimaryHex }}
              >
                {t.projectTemplatesTitle}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: activeThemeOpt.textMutedHex }}>
                {t.projectTemplatesSubtitle}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div
                role="tablist"
                aria-label="Template category filter"
                className="flex items-center gap-1 p-1 rounded-lg bg-[#0D1322] border border-white/10 overflow-x-auto no-scrollbar"
              >
                {TEMPLATE_CATEGORIES.map((category) => {
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`template-cat-${category.toLowerCase()}`}
                      onClick={() => setSelectedCategory(category)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                        active
                          ? 'bg-cyan-400 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>

              <div className="relative sm:w-52">
                <label htmlFor="template-search-input" className="sr-only">
                  Search templates
                </label>
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="template-search-input"
                  data-testid="template-search-input"
                  type="text"
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder={t.searchTemplatesPlaceholder}
                  className="w-full min-h-[40px] rounded-lg border border-white/10 bg-[#0D1322] ps-8 pe-8 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
                />
                {templateSearch && (
                  <button
                    type="button"
                    aria-label="Clear template search"
                    onClick={() => setTemplateSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {filteredTemplates.length === 0 ? (
            <div
              data-testid="templates-empty-state"
              className="rounded-xl border border-dashed border-white/15 bg-[#0C1220] p-8 text-center space-y-2"
            >
              <p className="text-sm font-medium text-slate-200">
                No templates match &ldquo;{templateSearch || selectedCategory}&rdquo;
              </p>
              <p className="text-xs text-slate-400">
                Try another category or clear your search filter.
              </p>
              <button
                type="button"
                data-testid="templates-reset-filter-btn"
                onClick={() => {
                  setSelectedCategory('All');
                  setTemplateSearch('');
                }}
                className="mt-2 inline-flex items-center justify-center rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition-colors min-h-[36px]"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div
              data-testid="project-templates-grid"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              {filteredTemplates.map((tpl) => {
                const blueprint = tpl.buildBlueprint('preview');
                return (
                  <article
                    key={tpl.id}
                    data-testid={`template-card-${tpl.id}`}
                    className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0D1322] hover:border-cyan-400/45 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewTemplateId(tpl.id)}
                      aria-label={`Preview ${tpl.name} layout`}
                      className="relative h-32 w-full bg-gradient-to-br from-[#0F172A] to-[#080C17] overflow-hidden border-b border-white/10 flex items-center justify-center text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <Film className="w-7 h-7 text-cyan-400/35" aria-hidden="true" />
                      <img
                        src={tpl.thumbnailSrc}
                        alt={`${tpl.name} template preview`}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="absolute inset-0 h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
                      />
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-slate-200">
                        <span className="truncate">
                          {tpl.category} · {tpl.aspectRatio}
                        </span>
                        <span className="shrink-0 text-cyan-300">
                          {tpl.targetDurationSec}s
                        </span>
                      </div>
                    </button>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <h3 className="text-sm font-semibold text-white">
                          {tpl.name}
                        </h3>
                        <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                          {tpl.summary}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-slate-400 truncate pt-0.5">
                          {blueprint.tracks.length} tracks · {blueprint.clips.length} clips · {blueprint.markers.length} markers
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {tpl.structureHint}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-white/5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-tabular text-slate-400 truncate">
                          {tpl.accentLabel}
                        </span>
                        <button
                          type="button"
                          data-testid={`use-template-btn-${tpl.id}`}
                          onClick={() => setPreviewTemplateId(tpl.id)}
                          aria-label={`Preview and use ${tpl.name} template`}
                          className="min-h-[38px] px-3.5 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-xs font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t.useTemplate}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Projects & Project Archive Workspace Switcher */}
        <section
          aria-labelledby="recent-projects-heading"
          data-testid="workspace-projects-section"
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2
                id="recent-projects-heading"
                className="text-base sm:text-lg font-semibold tracking-tight"
                style={{ color: activeThemeOpt.textPrimaryHex }}
              >
                {workspaceTab === 'active' ? t.recentProjects : t.projectArchive}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: activeThemeOpt.textMutedHex }}>
                {workspaceTab === 'active' ? t.recentProjectsSub : t.projectArchiveSub}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label={t.recentProjects}
                className="flex items-center gap-1 p-1 rounded-lg bg-[#0D1322] border border-white/10"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={workspaceTab === 'active'}
                  data-testid="workspace-tab-active"
                  onClick={() => setWorkspaceTab('active')}
                  style={
                    workspaceTab === 'active'
                      ? { backgroundColor: activeThemeOpt.accentCyanHex, color: '#000000' }
                      : undefined
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                    workspaceTab === 'active'
                      ? 'font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {t.activeTab} ({projects.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workspaceTab === 'archive'}
                  data-testid="workspace-tab-archive"
                  onClick={() => setWorkspaceTab('archive')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[32px] flex items-center gap-1.5 ${
                    workspaceTab === 'archive'
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {t.archiveTab} ({archivedProjects.length})
                  </span>
                </button>
              </div>

              <input
                ref={importZipInputRef}
                type="file"
                accept=".zip,application/zip"
                onChange={handleImportZipChange}
                className="hidden"
                aria-label={t.importZip}
              />
              <button
                type="button"
                data-testid="import-archive-zip-btn"
                onClick={() => importZipInputRef.current?.click()}
                style={{
                  backgroundColor: activeThemeOpt.cardHex,
                  borderColor: activeThemeOpt.borderColor,
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border hover:brightness-125 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                <span>{t.importZip}</span>
              </button>
            </div>
          </div>

          {archiveNotice && (
            <div
              role="status"
              data-testid="archive-status-banner"
              className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
                archiveNotice.kind === 'err'
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              <span className="truncate">{archiveNotice.text}</span>
              <button
                type="button"
                aria-label="Dismiss archive notification"
                onClick={() => setArchiveNotice(null)}
                className="p-1 text-slate-300 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {workspaceTab === 'active' ? (
            projects.length === 0 ? (
              <div
                data-testid="active-projects-empty-state"
                style={{
                  backgroundColor: activeThemeOpt.surfaceHex,
                  borderColor: activeThemeOpt.borderColor,
                }}
                className="rounded-2xl border border-dashed p-10 text-center space-y-2"
              >
                <Film className="w-8 h-8 text-cyan-400/70 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-200">{t.noActiveProjects}</p>
                {archivedProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setWorkspaceTab('archive')}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 min-h-[36px]"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>
                      {t.archiveTab} ({archivedProjects.length})
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div
                data-testid="recent-projects-grid"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                {projects.map((proj) => (
                  <article
                    key={proj.id}
                    data-testid={`project-card-${proj.id}`}
                    style={{
                      backgroundColor: activeThemeOpt.cardHex,
                      borderColor: activeThemeOpt.borderColor,
                    }}
                    className="group relative flex flex-col overflow-hidden rounded-xl border hover:brightness-110 transition-all shadow-lg"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      aria-label={`Open project ${proj.title}`}
                      className="flex flex-col text-start flex-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-t-xl"
                    >
                      {/* Thumbnail */}
                      <div className="relative h-36 w-full bg-[#090E19] overflow-hidden border-b border-white/10">
                        {proj.thumbnailSrc ? (
                          <img
                            src={proj.thumbnailSrc}
                            alt={proj.title}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        ) : (
                          <div className="h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0F172A] to-[#080C17] text-cyan-400/50">
                            <Film className="w-8 h-8 mb-1" />
                            <span className="text-[11px] font-mono-tabular text-slate-400">
                              Empty Timeline
                            </span>
                          </div>
                        )}
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
                        />
                        <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[11px] font-mono-tabular text-slate-200">
                          <span className="text-cyan-300">{proj.aspectRatio}</span>
                          <span>{proj.durationSec.toFixed(1)}s</span>
                        </div>
                      </div>

                      {/* Metadata + Date/Time + Saved Progress */}
                      <div className="p-4 flex flex-col gap-3 w-full">
                        <div>
                          <h3 className="text-sm font-semibold text-white truncate group-hover:text-cyan-300 transition-colors">
                            {proj.title}
                          </h3>
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400 font-mono-tabular">
                            <CalendarClock className="w-3.5 h-3.5 text-cyan-400/80 shrink-0" />
                            <span className="truncate">{formatProjectDateTime(proj.updatedAt)}</span>
                          </div>
                        </div>

                        {/* Saved Project Progress Bar */}
                        <div className="w-full">
                          <div className="mb-1 flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">
                              {proj.clipCount} {proj.clipCount === 1 ? 'clip' : 'clips'}
                            </span>
                            <span className="font-mono-tabular font-semibold text-cyan-300">
                              {proj.progressPct}%
                            </span>
                          </div>
                          <div
                            role="progressbar"
                            aria-label={`${proj.title} progress`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={proj.progressPct}
                            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
                          >
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-500"
                              style={{ width: `${proj.progressPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </button>

                    {/* Card Footer Actions */}
                    <div className="px-4 pb-3 pt-2 flex items-center justify-between gap-2 border-t border-white/5">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        style={{ color: activeThemeOpt.accentCyanHex }}
                        className="text-xs font-medium hover:brightness-125 py-1 whitespace-nowrap"
                      >
                        {t.openInEditor}
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          data-testid={`archive-project-btn-${proj.id}`}
                          onClick={() => handleArchiveClick(proj.id)}
                          aria-label={`${t.archiveBtn} ${proj.title}`}
                          title="Zip & Archive locally"
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/25 flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <Archive className="w-3 h-3" />
                          <span>{t.archiveBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(proj.id)}
                          aria-label={`Delete project ${proj.title}`}
                          title="Delete permanently"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )
          ) : archivedProjects.length === 0 ? (
            <div
              data-testid="archive-empty-state"
              className="rounded-2xl border border-dashed border-white/15 bg-[#0C1220] p-10 text-center space-y-2"
            >
              <Archive className="w-8 h-8 text-amber-400/70 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-200">No archived projects yet</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Click <strong>Archive</strong> on any card in Active Projects to compress it into a local .rorn.zip backup without deleting it permanently.
              </p>
              <button
                type="button"
                onClick={() => setWorkspaceTab('active')}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 text-xs font-medium text-slate-200 min-h-[36px]"
              >
                Back to Active Projects
              </button>
            </div>
          ) : (
            <div
              data-testid="archived-projects-grid"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              {archivedProjects.map((arch) => {
                const savings = formatArchiveSavings(arch.originalBytes, arch.zipBytes);
                return (
                  <article
                    key={arch.id}
                    data-testid={`archived-card-${arch.id}`}
                    className="flex flex-col overflow-hidden rounded-xl border border-amber-400/20 bg-[#0D1322] shadow-lg"
                  >
                    <div className="relative h-32 w-full bg-gradient-to-br from-[#0F172A] to-[#080C17] overflow-hidden border-b border-white/10 flex items-center justify-center">
                      <Archive className="w-7 h-7 text-amber-300/35" aria-hidden="true" />
                      {arch.thumbnailSrc && (
                        <img
                          src={arch.thumbnailSrc}
                          alt={arch.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="absolute inset-0 h-full w-full object-cover opacity-75"
                        />
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
                      />
                      <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[11px] font-mono-tabular text-slate-200">
                        <span className="text-amber-300">{arch.aspectRatio} · .rorn.zip</span>
                        <span>{arch.durationSec.toFixed(1)}s</span>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-white truncate">{arch.title}</h3>
                        <p className="text-[11px] font-mono-tabular text-slate-400 truncate">
                          Archived {formatProjectDateTime(arch.archivedAt)}
                        </p>
                        <p
                          data-testid={`archive-savings-${arch.id}`}
                          className="text-[11px] font-mono-tabular text-emerald-300 truncate"
                        >
                          {savings.label}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-slate-400 truncate">
                          {arch.clipCount} {arch.clipCount === 1 ? 'clip' : 'clips'} · {arch.progressPct}% complete
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-white/5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          data-testid={`restore-archive-btn-${arch.id}`}
                          onClick={() => handleRestoreClick(arch.id)}
                          aria-label={`Restore ${arch.title} from archive`}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-xs font-semibold text-slate-950 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-testid={`download-archive-btn-${arch.id}`}
                            onClick={() => handleDownloadClick(arch.id)}
                            aria-label={`Download ${arch.zipFilename}`}
                            title={`Download ${arch.zipFilename}`}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5 text-cyan-300" />
                            <span>.zip</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`delete-archive-btn-${arch.id}`}
                            onClick={() => onDeleteArchivedProject(arch.id)}
                            aria-label={`Permanently delete archived project ${arch.title}`}
                            title="Delete archived backup permanently"
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <TemplatePreviewModal
        templateId={previewTemplateId}
        existingProjects={projects}
        showWatermark={showWatermark}
        watermarkSettings={watermarkSettings}
        onClose={() => setPreviewTemplateId(null)}
        onConfirmApply={(tplId, customTitle) => {
          setPreviewTemplateId(null);
          onCreateFromTemplate(tplId, customTitle);
        }}
      />
    </div>
  );
};

