import { useEffect, useState } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import { FileSolverForm } from './components/FileSolverForm';
import { GeneratorForm } from './components/GeneratorForm';
import { PaperPreview } from './components/PaperPreview';
import { SavedPapersView } from './components/SavedPapersView';
import { SAMPLE_QUESTION_PAPER } from './data/samplePaper';
import { downloadQuestionPaperPdf } from './utils/exportPdf';
import type {
  GeneratePaperRequest,
  GeneratedQuestionPaper,
  QuestionViewMode,
  SolveFileRequest,
} from './types/question';

const STORAGE_KEY = 'prashnapatra_studio_saved_v1';

type ActiveTab = 'studio' | 'handnotes' | 'saved';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [deckMode, setDeckMode] = useState<'generate' | 'upload'>('generate');
  const [viewMode, setViewMode] = useState<QuestionViewMode>('combined');
  const [savedPapers, setSavedPapers] = useState<GeneratedQuestionPaper[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return [SAMPLE_QUESTION_PAPER];
  });

  const [activePaper, setActivePaper] = useState<GeneratedQuestionPaper>(() => savedPapers[0] || SAMPLE_QUESTION_PAPER);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedPapers.slice(0, 15)));
    } catch {
      // Ignore quota errors
    }
  }, [savedPapers]);

  const handleGenerate = async (req: GeneratePaperRequest) => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/questions/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'প্রশ্ন তৈরি করতে সমস্যা হয়েছে।');
      }

      const generated = data as GeneratedQuestionPaper;
      setActivePaper(generated);
      setSavedPapers((prev) => [generated, ...prev.filter((p) => p.id !== generated.id)]);
      setActiveTab('studio');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'সার্ভারের সাথে সংযোগে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSolveFiles = async (req: SolveFileRequest) => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/questions/solve-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'ফাইল থেকে হ্যান্ড নোট তৈরি করতে সমস্যা হয়েছে।');
      }

      const solved = data as GeneratedQuestionPaper;
      setActivePaper(solved);
      setSavedPapers((prev) => [solved, ...prev.filter((p) => p.id !== solved.id)]);
      setViewMode('combined');
      setActiveTab('studio');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ফাইল আপলোড বা বিশ্লেষণে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleTabSwitch = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'handnotes') {
      setViewMode('handnote');
    } else if (tab === 'studio' && viewMode === 'handnote') {
      setViewMode('combined');
    }
  };

  const handleDeletePaper = (id: string) => {
    setSavedPapers((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activePaper.id === id) {
        setActivePaper(next[0] || SAMPLE_QUESTION_PAPER);
      }
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleTabSwitch('studio');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            প্রশ্নপত্র স্টুডিও
          </a>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto">
            <button
              type="button"
              onClick={() => handleTabSwitch('studio')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'studio'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              প্রশ্ন তৈরি
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('handnotes')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'handnotes'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              হ্যান্ড নোট উত্তর
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('saved')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'saved'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              সংরক্ষিত সেট
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={async () => {
                try {
                  setIsExportingPdf(true);
                  await downloadQuestionPaperPdf(activePaper, viewMode);
                } finally {
                  setIsExportingPdf(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>PDF ডাউনলোড</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'saved' ? (
          <SavedPapersView
            papers={savedPapers}
            activePaperId={activePaper.id}
            onSelectPaper={(paper) => {
              setActivePaper(paper);
              setActiveTab('studio');
            }}
            onDeletePaper={handleDeletePaper}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Control Deck */}
            <aside className="no-print lg:col-span-4 xl:col-span-4 lg:sticky lg:top-20 space-y-3">
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setDeckMode('generate');
                  }}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    deckMode === 'generate'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  নতুন প্রশ্ন তৈরি
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setDeckMode('upload');
                  }}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    deckMode === 'upload'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ফাইল (PDF/ছবি) সমাধান
                </button>
              </div>

              {deckMode === 'generate' ? (
                <GeneratorForm
                  onGenerate={handleGenerate}
                  isLoading={isLoading}
                  errorMessage={errorMessage}
                />
              ) : (
                <FileSolverForm
                  onSolveFiles={handleSolveFiles}
                  isLoading={isLoading}
                  errorMessage={errorMessage}
                />
              )}
            </aside>

            {/* Right Interactive Document Stage */}
            <section className="lg:col-span-8 xl:col-span-8 min-w-0">
              <PaperPreview
                paper={activePaper}
                viewMode={viewMode}
                onChangeViewMode={setViewMode}
                isGenerating={isLoading}
              />
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
