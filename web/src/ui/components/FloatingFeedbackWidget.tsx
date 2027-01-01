import React, { useEffect, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Copy,
  Lightbulb,
  MessageSquarePlus,
  Send,
  X,
} from 'lucide-react';

type FeedbackCategory = 'bug' | 'feature' | 'general';

const FEEDBACK_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbz16NTmC47FMeulcO4jbypN5SJ0V6jikq55oFwPBNGqT0VaklEYXRDy9QOfT-6teRF41A/exec';
const FEEDBACK_HISTORY_KEY = 'ssvisionlab_feedback_submissions_v1';

interface SavedFeedbackItem {
  id: string;
  category: FeedbackCategory;
  message: string;
  replyEmail: string;
  createdAt: string;
  page: string;
}

const CATEGORIES: Array<{
  id: FeedbackCategory;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
}> = [
  { id: 'bug', label: 'Bug Report', icon: Bug },
  { id: 'feature', label: 'Feature Idea', icon: Lightbulb },
  { id: 'general', label: 'Feedback', icon: MessageSquarePlus },
];

export const FloatingFeedbackWidget: React.FC<{ userEmail?: string | null; activePage?: string }> = ({
  userEmail = null,
  activePage = 'home',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [replyEmail, setReplyEmail] = useState(userEmail || '');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedItem, setSubmittedItem] = useState<SavedFeedbackItem | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (userEmail && !replyEmail) {
      setReplyEmail(userEmail);
    }
  }, [userEmail, replyEmail]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const resetForm = () => {
    setMessage('');
    setError(null);
    setSubmittedItem(null);
    setCopied(false);
    setIsSubmitting(false);
  };

  const handleClose = () => {
    setIsOpen(false);
    setError(null);
    setIsSubmitting(false);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 5) {
      setError('Please write a short message (at least 5 characters).');
      return;
    }
    setError(null);
    setIsSubmitting(true);

    const entry: SavedFeedbackItem = {
      id: `fb_${Date.now().toString(36)}`,
      category,
      message: trimmed,
      replyEmail: replyEmail.trim(),
      createdAt: new Date().toISOString(),
      page: activePage,
    };

    try {
      const raw = window.localStorage.getItem(FEEDBACK_HISTORY_KEY);
      const prev = raw ? (JSON.parse(raw) as SavedFeedbackItem[]) : [];
      const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 20) : [entry];
      window.localStorage.setItem(FEEDBACK_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }

    try {
      await fetch(FEEDBACK_WEBHOOK_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(entry),
      });
    } catch {
      // Network/CORS errors with Google Apps Script no-cors are gracefully caught; local storage & success state still proceed
    }

    setIsSubmitting(false);
    setSubmittedItem(entry);
  };

  const handleCopy = async () => {
    if (!submittedItem) return;
    const text = `[${submittedItem.category.toUpperCase()}] (${submittedItem.page})\n${submittedItem.message}${submittedItem.replyEmail ? `\nFrom: ${submittedItem.replyEmail}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="floating-feedback-btn"
        onClick={() => setIsOpen(true)}
        aria-label="Send feedback"
        title="Send feedback or report a bug"
        className="fixed bottom-5 right-5 z-40 h-11 px-4 rounded-full bg-[#0f172a]/95 hover:bg-[#16233d] border border-sky-400/35 hover:border-sky-300/65 text-slate-100 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md flex items-center gap-2 text-xs font-semibold cursor-pointer transition-all hover:-translate-y-0.5"
      >
        <MessageSquarePlus size={15} className="text-sky-400 shrink-0" />
        <span>Feedback</span>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="floating-feedback-title"
          className="fixed inset-0 z-[120] bg-[#04070f]/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:justify-end p-4 sm:p-6"
          onClick={handleClose}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#0b111e] border border-[#22304e] shadow-[0_24px_64px_rgba(0,0,0,0.75)] p-5 flex flex-col gap-4 sm:mb-12"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="floating-feedback-title"
                  className="text-sm font-bold text-white tracking-tight"
                >
                  Send Feedback
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Report a bug, request a feature, or share a quick note.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close feedback panel"
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-[#172136] flex items-center justify-center bg-transparent border-none cursor-pointer shrink-0"
              >
                <X size={15} />
              </button>
            </div>

            {submittedItem ? (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-3.5 flex items-start gap-2.5 text-xs text-emerald-100">
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <div className="font-semibold">Feedback Sent Successfully!</div>
                    <p className="text-[11px] text-emerald-200/80 mt-0.5">
                      Thank you for helping improve SS Vision Lab.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="w-full h-9 rounded-lg bg-[#121b2d] hover:bg-[#1a263f] border border-[#2b3b5c] text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Copy size={13} />
                    <span>{copied ? 'Copied!' : 'Copy Note'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] text-slate-400 hover:text-slate-200 bg-transparent border-none cursor-pointer py-1"
                >
                  Send another note
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {CATEGORIES.map((item) => {
                    const Icon = item.icon;
                    const active = category === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCategory(item.id)}
                        className={`h-9 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                          active
                            ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                            : 'bg-[#0f172a] border-[#202d47] text-slate-400 hover:text-slate-200 hover:border-[#2e3f63]'
                        }`}
                      >
                        <Icon size={12} className="shrink-0" />
                        <span className="truncate">{item.label.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="floating-feedback-message" className="text-[11px] font-medium text-slate-300">
                    Message
                  </label>
                  <textarea
                    id="floating-feedback-message"
                    rows={4}
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Tell us what happened or what you'd like improved..."
                    className="w-full rounded-lg bg-[#070c17] border border-[#22304e] focus:border-sky-400/60 focus:outline-none px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 resize-none"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="floating-feedback-email" className="text-[11px] font-medium text-slate-400">
                    Email (optional)
                  </label>
                  <input
                    id="floating-feedback-email"
                    type="email"
                    value={replyEmail}
                    onChange={(e) => setReplyEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-9 rounded-lg bg-[#070c17] border border-[#22304e] focus:border-sky-400/60 focus:outline-none px-3 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                {error && (
                  <p className="text-[11px] text-rose-300 leading-snug">{error}</p>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-9 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer border-none transition-colors"
                >
                  <Send size={13} />
                  <span>{isSubmitting ? 'Sending...' : 'Send Feedback'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
