export type StudioThemeId = 'pure-black' | 'midnight-slate' | 'high-contrast';

export type StudioLanguageId = 'en' | 'de' | 'ru' | 'fr' | 'pl' | 'ar';

export interface StudioThemeOption {
  id: StudioThemeId;
  labelKey:
    | 'themePureBlack'
    | 'themeMidnightSlate'
    | 'themeHighContrast';
  subtitleKey:
    | 'themePureBlackSub'
    | 'themeMidnightSlateSub'
    | 'themeHighContrastSub';
  bgHex: string;
  surfaceHex: string;
  cardHex: string;
  headerHex: string;
  borderColor: string;
  accentCyanHex: string;
  accentBlueHex: string;
  textPrimaryHex: string;
  textMutedHex: string;
}

export const DEFAULT_STUDIO_THEME: StudioThemeId = 'pure-black';

export const STUDIO_THEMES: ReadonlyArray<StudioThemeOption> = [
  {
    id: 'pure-black',
    labelKey: 'themePureBlack',
    subtitleKey: 'themePureBlackSub',
    bgHex: '#000000',
    surfaceHex: '#070A10',
    cardHex: '#0B101B',
    headerHex: 'rgba(0, 0, 0, 0.92)',
    borderColor: 'rgba(0, 243, 255, 0.28)',
    accentCyanHex: '#00FFFF',
    accentBlueHex: '#00F3FF',
    textPrimaryHex: '#F3F4F6',
    textMutedHex: '#94A3B8',
  },
  {
    id: 'midnight-slate',
    labelKey: 'themeMidnightSlate',
    subtitleKey: 'themeMidnightSlateSub',
    bgHex: '#0B1120',
    surfaceHex: '#111B33',
    cardHex: '#16223F',
    headerHex: 'rgba(15, 23, 42, 0.94)',
    borderColor: 'rgba(56, 189, 248, 0.34)',
    accentCyanHex: '#67E8F9',
    accentBlueHex: '#38BDF8',
    textPrimaryHex: '#F8FAFC',
    textMutedHex: '#CBD5E1',
  },
  {
    id: 'high-contrast',
    labelKey: 'themeHighContrast',
    subtitleKey: 'themeHighContrastSub',
    bgHex: '#000000',
    surfaceHex: '#060910',
    cardHex: '#0E1624',
    headerHex: '#000000',
    borderColor: 'rgba(0, 255, 255, 0.72)',
    accentCyanHex: '#00FFFF',
    accentBlueHex: '#FFFFFF',
    textPrimaryHex: '#FFFFFF',
    textMutedHex: '#E2E8F0',
  },
];

export interface StudioLanguageOption {
  id: StudioLanguageId;
  badgeCode: 'EN' | 'DE' | 'RU' | 'FR' | 'PL' | 'AR';
  nativeName: string;
  dir: 'ltr' | 'rtl';
}

export const DEFAULT_STUDIO_LANGUAGE: StudioLanguageId = 'en';

export const STUDIO_LANGUAGES: ReadonlyArray<StudioLanguageOption> = [
  { id: 'en', badgeCode: 'EN', nativeName: 'English', dir: 'ltr' },
  { id: 'de', badgeCode: 'DE', nativeName: 'Deutsch', dir: 'ltr' },
  { id: 'ru', badgeCode: 'RU', nativeName: 'Русский', dir: 'ltr' },
  { id: 'fr', badgeCode: 'FR', nativeName: 'Français', dir: 'ltr' },
  { id: 'pl', badgeCode: 'PL', nativeName: 'Polski', dir: 'ltr' },
  { id: 'ar', badgeCode: 'AR', nativeName: 'العربية', dir: 'rtl' },
];

export interface StudioStrings {
  studioWorkspace: string;
  languageLabel: string;
  themeLabel: string;
  formats: string;
  settings: string;
  heroTitle: string;
  heroSubtitle: string;
  newButton: string;
  templatesLabel: string;
  activeArchivedStats: string;
  projectTemplatesTitle: string;
  projectTemplatesSubtitle: string;
  searchTemplatesPlaceholder: string;
  useTemplate: string;
  recentProjects: string;
  projectArchive: string;
  recentProjectsSub: string;
  projectArchiveSub: string;
  activeTab: string;
  archiveTab: string;
  importZip: string;
  noActiveProjects: string;
  noArchivedProjects: string;
  openInEditor: string;
  archiveBtn: string;
  restoreBtn: string;
  backToHome: string;
  studioSettingsTitle: string;
  studioSettingsSubtitle: string;
  tabStorage: string;
  tabAutoSave: string;
  tabAppearance: string;
  closeSettings: string;
  proxies720p: string;
  cachedMedia: string;
  estTempSpace: string;
  reclaimable: string;
  cacheWarningTitle: string;
  cacheWarningBody: string;
  clearTemporaryCache: string;
  autoSaveActiveTitle: string;
  autoSaveLastSaved: string;
  autoSaveDefaultSub: string;
  saveSnapshotNow: string;
  clear: string;
  noSnapshotsYet: string;
  restore: string;
  appThemeSection: string;
  appThemeSectionSub: string;
  appLanguageSection: string;
  appLanguageSectionSub: string;
  rtlActiveNote: string;
  themePureBlack: string;
  themePureBlackSub: string;
  themeMidnightSlate: string;
  themeMidnightSlateSub: string;
  themeHighContrast: string;
  themeHighContrastSub: string;
}

export const STUDIO_TRANSLATIONS: Record<StudioLanguageId, StudioStrings> = {
  en: {
    studioWorkspace: 'Studio Workspace',
    languageLabel: 'Language',
    themeLabel: 'Theme',
    formats: 'Formats',
    settings: 'Settings',
    heroTitle: 'Create & Edit in 4K',
    heroSubtitle:
      'Start a fresh multi-track timeline or continue your recent edits right where you left off.',
    newButton: 'NEW',
    templatesLabel: 'Templates',
    activeArchivedStats: '{active} active · {archived} archived',
    projectTemplatesTitle: 'Project Templates',
    projectTemplatesSubtitle:
      'Preview pre-configured tracks, dummy clips, and markers before applying',
    searchTemplatesPlaceholder: 'Search templates...',
    useTemplate: 'Use Template',
    recentProjects: 'Recent Projects',
    projectArchive: 'Project Archive',
    recentProjectsSub:
      'Auto-saved locally — archive older edits as compressed .zip packages anytime',
    projectArchiveSub:
      'Compressed .rorn.zip backups stored locally without permanent deletion',
    activeTab: 'Active',
    archiveTab: 'Archive',
    importZip: 'Import .zip',
    noActiveProjects: 'No active projects in workspace',
    noArchivedProjects: 'No archived projects yet',
    openInEditor: 'Open in Editor →',
    archiveBtn: 'Archive',
    restoreBtn: 'Restore',
    backToHome: 'Back to Home',
    studioSettingsTitle: 'Studio Settings',
    studioSettingsSubtitle:
      'Appearance, language, temporary proxy cache & local snapshots',
    tabStorage: 'Storage & Cache',
    tabAutoSave: 'Auto-Save',
    tabAppearance: 'Theme & Language',
    closeSettings: 'Close Settings',
    proxies720p: '720p Proxies',
    cachedMedia: 'Cached Media',
    estTempSpace: 'Est. Temp Space',
    reclaimable: 'Reclaimable',
    cacheWarningTitle: 'Warning before clearing temporary cache',
    cacheWarningBody:
      'Clearing the temporary cache revokes generated 720p proxy blob URLs and unloads cached media elements from memory to free up space. Your saved projects and timeline clips remain safe.',
    clearTemporaryCache: 'Clear Temporary Cache',
    autoSaveActiveTitle: 'Background Auto-Save Active ({sec}s interval)',
    autoSaveLastSaved: 'Last saved: {time}',
    autoSaveDefaultSub:
      'Automatically writes snapshots to local storage every 30 seconds',
    saveSnapshotNow: 'Save Snapshot Now',
    clear: 'Clear',
    noSnapshotsYet:
      'No 30-second periodic snapshots recorded yet. Keep editing or click Save Snapshot Now.',
    restore: 'Restore',
    appThemeSection: 'App Theme',
    appThemeSectionSub: 'Applies across workspace, modals & preview chrome',
    appLanguageSection: 'App Language',
    appLanguageSectionSub:
      '6 offline languages · Arabic automatically enables RTL layout',
    rtlActiveNote: 'RTL interface layout active (video timeline stays LTR)',
    themePureBlack: 'Pure Black',
    themePureBlackSub: '#000000 + Neon Cyan #00FFFF / #00F3FF',
    themeMidnightSlate: 'Midnight Slate',
    themeMidnightSlateSub: 'Deep Slate + Ice Cyan & Steel Blue',
    themeHighContrast: 'High Contrast',
    themeHighContrastSub: 'Pitch Black + High-Legibility White & Cyan',
  },
  de: {
    studioWorkspace: 'Studio-Arbeitsbereich',
    languageLabel: 'Sprache',
    themeLabel: 'Design',
    formats: 'Formate',
    settings: 'Einstellungen',
    heroTitle: 'Erstellen & Bearbeiten in 4K',
    heroSubtitle:
      'Starte eine neue Mehrspur-Timeline oder setze deine letzten Schnitte direkt fort.',
    newButton: 'NEU',
    templatesLabel: 'Vorlagen',
    activeArchivedStats: '{active} aktiv · {archived} archiviert',
    projectTemplatesTitle: 'Projektvorlagen',
    projectTemplatesSubtitle:
      'Vorkonfigurierte Spuren, Clips und Marker vorab ansehen',
    searchTemplatesPlaceholder: 'Vorlagen suchen...',
    useTemplate: 'Vorlage nutzen',
    recentProjects: 'Letzte Projekte',
    projectArchive: 'Projektarchiv',
    recentProjectsSub:
      'Lokal automatisch gespeichert — ältere Projekte jederzeit als .zip archivieren',
    projectArchiveSub:
      'Komprimierte .rorn.zip-Sicherungen lokal gespeichert',
    activeTab: 'Aktiv',
    archiveTab: 'Archiv',
    importZip: '.zip importieren',
    noActiveProjects: 'Keine aktiven Projekte vorhanden',
    noArchivedProjects: 'Noch keine archivierten Projekte',
    openInEditor: 'Im Editor öffnen →',
    archiveBtn: 'Archiv',
    restoreBtn: 'Wiederherst.',
    backToHome: 'Zurück zum Start',
    studioSettingsTitle: 'Studio Settings',
    studioSettingsSubtitle:
      'Design, Sprache, Proxy-Cache & lokale Schnappschüsse',
    tabStorage: 'Speicher & Cache',
    tabAutoSave: 'Auto-Speichern',
    tabAppearance: 'Design & Sprache',
    closeSettings: 'Einstellungen schließen',
    proxies720p: '720p-Proxys',
    cachedMedia: 'Zwischengesp. Medien',
    estTempSpace: 'Temp. Speicher',
    reclaimable: 'Freigebbar',
    cacheWarningTitle: 'Hinweis vor dem Leeren des temporären Caches',
    cacheWarningBody:
      'Beim Leeren werden erzeugte 720p-Proxy-URLs und zwischengespeicherte Medienelemente entfernt. Deine gespeicherten Projekte und Clips bleiben sicher.',
    clearTemporaryCache: 'Temporären Cache leeren',
    autoSaveActiveTitle: 'Auto-Speichern aktiv ({sec}s-Intervall)',
    autoSaveLastSaved: 'Zuletzt gespeichert: {time}',
    autoSaveDefaultSub: 'Schreibt alle 30 Sekunden lokale Schnappschüsse',
    saveSnapshotNow: 'Jetzt sichern',
    clear: 'Leeren',
    noSnapshotsYet:
      'Noch keine 30s-Schnappschüsse vorhanden. Bearbeite weiter oder klicke Jetzt sichern.',
    restore: 'Laden',
    appThemeSection: 'App-Design',
    appThemeSectionSub: 'Gilt sofort für Arbeitsbereich und Studio-Oberfläche',
    appLanguageSection: 'App-Sprache',
    appLanguageSectionSub:
      '6 Offline-Sprachen · Arabisch aktiviert automatisch RTL-Layout',
    rtlActiveNote: 'RTL-Layout aktiv (Video-Timeline bleibt LTR)',
    themePureBlack: 'Reines Schwarz',
    themePureBlackSub: '#000000 + Neon-Cyan #00FFFF / #00F3FF',
    themeMidnightSlate: 'Mitternachtsschiefer',
    themeMidnightSlateSub: 'Tiefes Schiefer + Eis-Cyan & Stahlblau',
    themeHighContrast: 'Hoher Kontrast',
    themeHighContrastSub: 'Tiefschwarz + maximaler Weiß/Cyan-Kontrast',
  },
  ru: {
    studioWorkspace: 'Рабочая студия',
    languageLabel: 'Язык',
    themeLabel: 'Тема',
    formats: 'Форматы',
    settings: 'Настройки',
    heroTitle: 'Монтаж и экспорт в 4K',
    heroSubtitle:
      'Создайте новую многодорожечную ленту времени или продолжите недавние проекты.',
    newButton: 'НОВЫЙ',
    templatesLabel: 'Шаблоны',
    activeArchivedStats: '{active} активных · {archived} в архиве',
    projectTemplatesTitle: 'Шаблоны проектов',
    projectTemplatesSubtitle:
      'Просматривайте готовые дорожки, клипы и маркеры перед применением',
    searchTemplatesPlaceholder: 'Поиск шаблонов...',
    useTemplate: 'Выбрать',
    recentProjects: 'Недавние проекты',
    projectArchive: 'Архив проектов',
    recentProjectsSub:
      'Локальное автосохранение — архивируйте старые проекты в .zip в любой момент',
    projectArchiveSub: 'Сжатые резервные копии .rorn.zip на устройстве',
    activeTab: 'Активные',
    archiveTab: 'Архив',
    importZip: 'Импорт .zip',
    noActiveProjects: 'Нет активных проектов',
    noArchivedProjects: 'Архив пуст',
    openInEditor: 'Открыть в редакторе →',
    archiveBtn: 'В архив',
    restoreBtn: 'Восст.',
    backToHome: 'На главную',
    studioSettingsTitle: 'Настройки студии',
    studioSettingsSubtitle:
      'Тема, язык, временный прокси-кэш и локальные снимки',
    tabStorage: 'Память и кэш',
    tabAutoSave: 'Автосохранение',
    tabAppearance: 'Тема и язык',
    closeSettings: 'Закрыть настройки',
    proxies720p: 'Прокси 720p',
    cachedMedia: 'Медиа в кэше',
    estTempSpace: 'Врем. память',
    reclaimable: 'Можно очистить',
    cacheWarningTitle: 'Предупреждение перед очисткой временного кэша',
    cacheWarningBody:
      'Очистка удалит временные 720p прокси-ссылки и выгрузит кэш из памяти. Ваши сохранённые проекты и клипы останутся в безопасности.',
    clearTemporaryCache: 'Очистить временный кэш',
    autoSaveActiveTitle: 'Фоновое автосохранение ({sec}с)',
    autoSaveLastSaved: 'Сохранено: {time}',
    autoSaveDefaultSub: 'Автоматически сохраняет снимки каждые 30 секунд',
    saveSnapshotNow: 'Сохранить сейчас',
    clear: 'Очистить',
    noSnapshotsYet:
      'Снимки ещё не созданы. Продолжайте монтаж или нажмите «Сохранить сейчас».',
    restore: 'Восстановить',
    appThemeSection: 'Тема приложения',
    appThemeSectionSub: 'Мгновенно меняет цвета интерфейса студии',
    appLanguageSection: 'Язык приложения',
    appLanguageSectionSub:
      '6 офлайн-языков · Арабский автоматически включает RTL',
    rtlActiveNote: 'Режим RTL активен (таймлайн остаётся слева направо)',
    themePureBlack: 'Чистый чёрный',
    themePureBlackSub: '#000000 + Неоновый циан #00FFFF / #00F3FF',
    themeMidnightSlate: 'Полуночный сланец',
    themeMidnightSlateSub: 'Тёмный сланец + ледяной циан',
    themeHighContrast: 'Высокий контраст',
    themeHighContrastSub: 'Чёрный фон + чёткий белый и циан',
  },
  fr: {
    studioWorkspace: 'Espace Studio',
    languageLabel: 'Langue',
    themeLabel: 'Thème',
    formats: 'Formats',
    settings: 'Paramètres',
    heroTitle: 'Créer & Monter en 4K',
    heroSubtitle:
      'Démarrez une timeline multipiste ou reprenez vos montages récents exactement où vous les avez laissés.',
    newButton: 'NOUVEAU',
    templatesLabel: 'Modèles',
    activeArchivedStats: '{active} actifs · {archived} archivés',
    projectTemplatesTitle: 'Modèles de projet',
    projectTemplatesSubtitle:
      'Prévisualisez pistes, clips et repères avant d’appliquer',
    searchTemplatesPlaceholder: 'Rechercher un modèle...',
    useTemplate: 'Utiliser',
    recentProjects: 'Projets récents',
    projectArchive: 'Archive des projets',
    recentProjectsSub:
      'Sauvegarde locale automatique — archivez vos montages en .zip à tout moment',
    projectArchiveSub: 'Sauvegardes compressées .rorn.zip stockées localement',
    activeTab: 'Actifs',
    archiveTab: 'Archive',
    importZip: 'Importer .zip',
    noActiveProjects: 'Aucun projet actif dans l’espace',
    noArchivedProjects: 'Aucun projet archivé',
    openInEditor: 'Ouvrir dans l’éditeur →',
    archiveBtn: 'Archiver',
    restoreBtn: 'Restaurer',
    backToHome: 'Accueil',
    studioSettingsTitle: 'Paramètres Studio',
    studioSettingsSubtitle:
      'Thème, langue, cache proxy temporaire et instantanés locaux',
    tabStorage: 'Stockage & Cache',
    tabAutoSave: 'Sauvegarde auto',
    tabAppearance: 'Thème & Langue',
    closeSettings: 'Fermer les paramètres',
    proxies720p: 'Proxies 720p',
    cachedMedia: 'Médias en cache',
    estTempSpace: 'Espace temp.',
    reclaimable: 'Libérable',
    cacheWarningTitle: 'Avertissement avant de vider le cache temporaire',
    cacheWarningBody:
      'Vider le cache révoque les URL proxy 720p et libère la mémoire média. Vos projets enregistrés et clips restent intacts.',
    clearTemporaryCache: 'Vider le cache temporaire',
    autoSaveActiveTitle: 'Sauvegarde auto active ({sec}s)',
    autoSaveLastSaved: 'Dernière sauvegarde : {time}',
    autoSaveDefaultSub: 'Enregistre des instantanés locaux toutes les 30 secondes',
    saveSnapshotNow: 'Enregistrer maintenant',
    clear: 'Effacer',
    noSnapshotsYet:
      'Aucun instantané 30s enregistré. Continuez le montage ou cliquez sur Enregistrer.',
    restore: 'Restaurer',
    appThemeSection: 'Thème de l’application',
    appThemeSectionSub: 'S’applique immédiatement à tout le studio',
    appLanguageSection: 'Langue de l’application',
    appLanguageSectionSub:
      '6 langues hors ligne · L’arabe active le mode RTL',
    rtlActiveNote: 'Disposition RTL active (timeline vidéo maintenue en LTR)',
    themePureBlack: 'Noir Pur',
    themePureBlackSub: '#000000 + Cyan Néon #00FFFF / #00F3FF',
    themeMidnightSlate: 'Ardoise Minuit',
    themeMidnightSlateSub: 'Ardoise profonde + Cyan glacé',
    themeHighContrast: 'Haut Contraste',
    themeHighContrastSub: 'Noir absolu + Blanc et Cyan haute lisibilité',
  },
  pl: {
    studioWorkspace: 'Przestrzeń Studio',
    languageLabel: 'Język',
    themeLabel: 'Motyw',
    formats: 'Formaty',
    settings: 'Ustawienia',
    heroTitle: 'Twórz i montuj w 4K',
    heroSubtitle:
      'Rozpocznij nową oś wielościeżkową lub kontynuuj ostatnie projekty bez utraty zmian.',
    newButton: 'NOWY',
    templatesLabel: 'Szablony',
    activeArchivedStats: '{active} aktywne · {archived} zarchiwizowane',
    projectTemplatesTitle: 'Szablony projektów',
    projectTemplatesSubtitle:
      'Podejrzyj skonfigurowane ścieżki, klipy i znaczniki przed użyciem',
    searchTemplatesPlaceholder: 'Szukaj szablonów...',
    useTemplate: 'Użyj',
    recentProjects: 'Ostatnie projekty',
    projectArchive: 'Archiwum projektów',
    recentProjectsSub:
      'Lokalny autozapis — archiwizuj starsze projekty jako pakiety .zip',
    projectArchiveSub: 'Skompresowane kopie .rorn.zip zapisane lokalnie',
    activeTab: 'Aktywne',
    archiveTab: 'Archiwum',
    importZip: 'Importuj .zip',
    noActiveProjects: 'Brak aktywnych projektów',
    noArchivedProjects: 'Brak zarchiwizowanych projektów',
    openInEditor: 'Otwórz w edytorze →',
    archiveBtn: 'Archiwizuj',
    restoreBtn: 'Przywróć',
    backToHome: 'Ekran główny',
    studioSettingsTitle: 'Ustawienia Studio',
    studioSettingsSubtitle:
      'Motyw, język, pamięć podręczna proxy i lokalne migawki',
    tabStorage: 'Pamięć i cache',
    tabAutoSave: 'Autozapis',
    tabAppearance: 'Motyw i język',
    closeSettings: 'Zamknij ustawienia',
    proxies720p: 'Proxy 720p',
    cachedMedia: 'Media w cache',
    estTempSpace: 'Pamięć tymcz.',
    reclaimable: 'Do zwolnienia',
    cacheWarningTitle: 'Ostrzeżenie przed czyszczeniem pamięci tymczasowej',
    cacheWarningBody:
      'Wyczyszczenie pamięci usuwa tymczasowe adresy proxy 720p z pamięci RAM. Zapisane projekty i klipy pozostają bezpieczne.',
    clearTemporaryCache: 'Wyczyść cache tymczasowy',
    autoSaveActiveTitle: 'Autozapis w tle aktywny (co {sec}s)',
    autoSaveLastSaved: 'Ostatni zapis: {time}',
    autoSaveDefaultSub: 'Automatycznie zapisuje migawki co 30 sekund',
    saveSnapshotNow: 'Zapisz migawkę',
    clear: 'Wyczyść',
    noSnapshotsYet:
      'Brak migawek 30s. Kontynuuj montaż lub kliknij Zapisz migawkę.',
    restore: 'Przywróć',
    appThemeSection: 'Motyw aplikacji',
    appThemeSectionSub: 'Zmienia paletę całego studia i okien dialogowych',
    appLanguageSection: 'Język aplikacji',
    appLanguageSectionSub:
      '6 języków offline · Arabski automatycznie włącza układ RTL',
    rtlActiveNote: 'Układ RTL aktywny (oś czasu pozostaje LTR)',
    themePureBlack: 'Czysta czerń',
    themePureBlackSub: '#000000 + Neonowy Cyjan #00FFFF / #00F3FF',
    themeMidnightSlate: 'Nocny łupkowy',
    themeMidnightSlateSub: 'Głęboki łupkowy + lodowy cyjan',
    themeHighContrast: 'Wysoki kontrast',
    themeHighContrastSub: 'Pełna czerń + wysoki kontrast bieli i cyjanu',
  },
  ar: {
    studioWorkspace: 'مساحة الاستوديو',
    languageLabel: 'اللغة',
    themeLabel: 'المظهر',
    formats: 'الصيغ',
    settings: 'الإعدادات',
    heroTitle: 'أنشئ وحرّر بدقة 4K',
    heroSubtitle:
      'ابدأ خطاً زمنياً جديداً متعدد المسارات أو تابع مشاريعك الأخيرة من حيث توقفت.',
    newButton: 'جديد',
    templatesLabel: 'القوالب',
    activeArchivedStats: '{active} نشط · {archived} مؤرشف',
    projectTemplatesTitle: 'قوالب المشاريع',
    projectTemplatesSubtitle:
      'عاين المسارات والمقاطع والعلامات الجاهزة قبل التطبيق',
    searchTemplatesPlaceholder: 'ابحث في القوالب...',
    useTemplate: 'استخدم القالب',
    recentProjects: 'المشاريع الأخيرة',
    projectArchive: 'أرشيف المشاريع',
    recentProjectsSub:
      'حفظ تلقائي محلي — أرشف المشاريع القديمة كحزم ‎.zip في أي وقت',
    projectArchiveSub: 'نسخ احتياطية مضغوطة ‎.rorn.zip محفوظة محلياً',
    activeTab: 'النشطة',
    archiveTab: 'الأرشيف',
    importZip: 'استيراد ‎.zip',
    noActiveProjects: 'لا توجد مشاريع نشطة حالياً',
    noArchivedProjects: 'لا توجد مشاريع مؤرشفة بعد',
    openInEditor: 'فتح في المحرر ←',
    archiveBtn: 'أرشفة',
    restoreBtn: 'استعادة',
    backToHome: 'العودة للرئيسية',
    studioSettingsTitle: 'إعدادات الاستوديو',
    studioSettingsSubtitle:
      'المظهر، اللغة، الذاكرة المؤقتة للوسائط واللقطات المحلية',
    tabStorage: 'التخزين والذاكرة المؤقتة',
    tabAutoSave: 'الحفظ التلقائي',
    tabAppearance: 'المظهر واللغة',
    closeSettings: 'إغلاق الإعدادات',
    proxies720p: 'نسخ 720p',
    cachedMedia: 'وسائط مخبأة',
    estTempSpace: 'المساحة المؤقتة',
    reclaimable: 'قابلة للتفريغ',
    cacheWarningTitle: 'تنبيه قبل مسح الذاكرة المؤقتة',
    cacheWarningBody:
      'سيؤدي مسح الذاكرة المؤقتة إلى إزالة روابط البروكسي المؤقتة 720p وتفريغ عناصر الذاكرة، مع بقاء مشاريعك ومقاطعك محفوظة بأمان.',
    clearTemporaryCache: 'مسح الذاكرة المؤقتة',
    autoSaveActiveTitle: 'الحفظ التلقائي نشط (كل {sec} ثانية)',
    autoSaveLastSaved: 'آخر حفظ: {time}',
    autoSaveDefaultSub: 'يحفظ لقطات احتياطية محلياً كل 30 ثانية',
    saveSnapshotNow: 'حفظ لقطة الآن',
    clear: 'مسح',
    noSnapshotsYet:
      'لا توجد لقطات محفوظة بعد. تابع التحرير أو اضغط حفظ لقطة الآن.',
    restore: 'استعادة',
    appThemeSection: 'مظهر التطبيق',
    appThemeSectionSub: 'ينطبق فوراً على الشاشة الرئيسية والنوافذ والواجهة',
    appLanguageSection: 'لغة التطبيق',
    appLanguageSectionSub:
      '٦ لغات بدون إنترنت · العربية تفعّل الاتجاه من اليمين لليسار RTL',
    rtlActiveNote: 'تم تفعيل اتجاه RTL (يبقى خط الفيديو من اليسار لليمين LTR)',
    themePureBlack: 'أسود نقي',
    themePureBlackSub: '#000000 + سماوي نيون #00FFFF / #00F3FF',
    themeMidnightSlate: 'أردوازي ليلي',
    themeMidnightSlateSub: 'أردوازي داكن + سماوي جليدي وأزرق فولاذي',
    themeHighContrast: 'تباين عالٍ',
    themeHighContrastSub: 'أسود داكن + تباين قوي للأبيض والسماوي',
  },
};

export const THEME_STORAGE_KEY = 'rorn_studio_theme_v1';
export const LANGUAGE_STORAGE_KEY = 'rorn_studio_language_v1';

export function normalizeStudioThemeId(raw: string | null | undefined): StudioThemeId {
  if (raw === 'midnight-slate' || raw === 'high-contrast' || raw === 'pure-black') {
    return raw;
  }
  return DEFAULT_STUDIO_THEME;
}

export function normalizeStudioLanguageId(raw: string | null | undefined): StudioLanguageId {
  if (!raw) return DEFAULT_STUDIO_LANGUAGE;
  const base = raw.trim().toLowerCase().split(/[-_,]/)[0];
  if (
    base === 'en' ||
    base === 'de' ||
    base === 'ru' ||
    base === 'fr' ||
    base === 'pl' ||
    base === 'ar'
  ) {
    return base;
  }
  return DEFAULT_STUDIO_LANGUAGE;
}

export function getStudioThemeOption(id: StudioThemeId): StudioThemeOption {
  return STUDIO_THEMES.find((t) => t.id === id) ?? STUDIO_THEMES[0];
}

export function getStudioLanguageOption(id: StudioLanguageId): StudioLanguageOption {
  return STUDIO_LANGUAGES.find((l) => l.id === id) ?? STUDIO_LANGUAGES[0];
}

export function getStudioStrings(language: StudioLanguageId): StudioStrings {
  return STUDIO_TRANSLATIONS[language] ?? STUDIO_TRANSLATIONS.en;
}

export function formatStudioString(
  template: string,
  vars: Record<string, string | number>
): string {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.replaceAll(`{${key}}`, String(value)),
    template
  );
}

export function loadSavedStudioTheme(): StudioThemeId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_STUDIO_THEME;
    return normalizeStudioThemeId(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_STUDIO_THEME;
  }
}

export function saveStudioTheme(themeId: StudioThemeId): StudioThemeId {
  const safe = normalizeStudioThemeId(themeId);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, safe);
    }
  } catch {
    // Ignore storage errors in restricted WebViews
  }
  return safe;
}

export function loadSavedStudioLanguage(): StudioLanguageId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_STUDIO_LANGUAGE;
    return normalizeStudioLanguageId(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return DEFAULT_STUDIO_LANGUAGE;
  }
}

export function saveStudioLanguage(languageId: StudioLanguageId): StudioLanguageId {
  const safe = normalizeStudioLanguageId(languageId);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, safe);
    }
  } catch {
    // Ignore storage errors in restricted WebViews
  }
  return safe;
}
