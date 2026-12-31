import React, { useEffect, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Lightbulb,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Star,
  X,
} from 'lucide-react';

type FeedbackCategory = 'bug' | 'feature' | 'general';

const FEEDBACK_WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbz16NTmC47FMeulcO4jbypN5SJ0V6jikq55oFwPBNGqT0VaklEYXRDy9QOfT-6teRF41A/exec';
const FEEDBACK_HISTORY_KEY = 'ssvisionlab_feedback_submissions_v1';

interface SavedFeedbackItem {
  id: string;
  category: FeedbackCategory;
  message: string;
  name: string;
  rating: number;
  createdAt: string;
  page: string;
}

interface FeedbackReview {
  timestamp: string | number;
  name: string;
  rating: number;
  message: string;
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
  const [activeTab, setActiveTab] = useState<'write' | 'reviews'>('write');
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [name, setName] = useState(userEmail || '');
  const [rating, setRating] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [submittedItem, setSubmittedItem] = useState<SavedFeedbackItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reviews, setReviews] = useState<FeedbackReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [reviewsRefreshKey, setReviewsRefreshKey] = useState(0);

  useEffect(() => {
    if (userEmail && !name) {
      setName(userEmail);
    }
  }, [userEmail, name]);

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

  useEffect(() => {
    if (!isOpen || activeTab !== 'reviews' || reviewsLoaded) return;
    let cancelled = false;
    setReviewsLoading(true);
    setReviewsError(null);

    void fetch(FEEDBACK_WEB_APP_URL, { method: 'GET', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Reviews request failed (${response.status}).`);
        }
        const data: unknown = await response.json();
        if (!Array.isArray(data)) {
          throw new Error('Reviews response was not a list.');
        }
        return data.flatMap((item: unknown) => {
          if (typeof item !== 'object' || item === null) return [];
          const record = item as Record<string, unknown>;
          const score = Number(record.rating);
          const timestamp = record.timestamp;
          if (typeof record.message !== 'string') return [];
          return [{
            timestamp: typeof timestamp === 'string' || typeof timestamp === 'number' ? timestamp : '',
            name: typeof record.name === 'string' && record.name.trim() ? record.name.trim() : 'Anonymous',
            rating: Number.isFinite(score) ? Math.min(5, Math.max(0, score)) : 0,
            message: record.message,
          }];
        });
      })
      .then((items: FeedbackReview[]) => {
        if (!cancelled) {
          setReviews(items);
          setReviewsLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setReviewsError('Could not load reviews. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setReviewsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, isOpen, reviewsLoaded, reviewsRefreshKey]);

  const refreshReviews = () => {
    setReviewsLoaded(false);
    setReviewsError(null);
    setReviewsRefreshKey((key) => key + 1);
  };

  const resetForm = () => {
    setMessage('');
    setError(null);
    setSubmittedItem(null);
    setRating(5);
  };

  const handleClose = () => {
    setIsOpen(false);
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 5) {
      setError('Please write a short message (at least 5 characters).');
      return;
    }
    setError(null);
    setSubmitting(true);

    const categoryLabel = CATEGORIES.find((item) => item.id === category)?.label || 'Feedback';
    const entry: SavedFeedbackItem = {
      id: `fb_${Date.now().toString(36)}`,
      category,
      message: `[${categoryLabel}] (${activePage})\n\n${trimmed}`,
      name: name.trim() || 'Anonymous',
      rating,
      createdAt: new Date().toISOString(),
      page: activePage,
    };

    try {
      await fetch(FEEDBACK_WEB_APP_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({
          name: entry.name,
          rating: entry.rating,
          message: entry.message,
        }),
      });
    } catch {
      setError('Could not send feedback. Please check your connection and try again.');
      setSubmitting(false);
      return;
    }

    try {
      const raw = window.localStorage.getItem(FEEDBACK_HISTORY_KEY);
      const prev = raw ? (JSON.parse(raw) as SavedFeedbackItem[]) : [];
      const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 20) : [entry];
      window.localStorage.setItem(FEEDBACK_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Local history is optional; the feedback request has already been sent.
    }

    setSubmittedItem(entry);
    setSubmitting(false);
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

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#070c17] p-1">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'write'}
                onClick={() => setActiveTab('write')}
                className={`h-8 rounded-md text-[11px] font-semibold transition-colors ${
                  activeTab === 'write' ? 'bg-[#1a2942] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Leave Feedback
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'reviews'}
                onClick={() => setActiveTab('reviews')}
                className={`h-8 rounded-md text-[11px] font-semibold transition-colors ${
                  activeTab === 'reviews' ? 'bg-[#1a2942] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All Reviews
              </button>
            </div>

            {activeTab === 'reviews' ? (
              <section role="tabpanel" aria-label="All reviews" className="flex min-h-0 flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    {reviewsLoaded ? `${reviews.length} review${reviews.length === 1 ? '' : 's'}` : 'Community feedback'}
                  </span>
                  <button
                    type="button"
                    onClick={refreshReviews}
                    disabled={reviewsLoading}
                    aria-label="Refresh reviews"
                    title="Refresh reviews"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#26344d] bg-[#111a2b] text-slate-300 hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={reviewsLoading ? 'animate-spin' : ''} />
                  </button>
                </div>
                {reviewsError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                    {reviewsError}
                  </div>
                )}
                {reviewsLoading ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
                    <RefreshCw size={14} className="animate-spin" />
                    Loading reviews...
                  </div>
                ) : reviewsLoaded && reviews.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No reviews yet.</p>
                ) : (
                  <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
                    {reviews.map((review, index) => {
                      const date = new Date(review.timestamp);
                      const dateLabel = Number.isNaN(date.getTime())
                        ? ''
                        : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
                      return (
                        <article
                          key={`${review.timestamp}-${index}`}
                          className="rounded-lg border border-[#22304e] bg-[#0f172a] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 truncate text-[11px] font-semibold text-slate-200">{review.name}</span>
                            <span className="shrink-0 text-[10px] text-slate-500">{dateLabel}</span>
                          </div>
                          <div className="mt-1 flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
                            {[1, 2, 3, 4, 5].map((value) => (
                              <Star
                                key={value}
                                size={11}
                                className={value <= review.rating ? 'text-amber-300' : 'text-slate-700'}
                                fill={value <= review.rating ? 'currentColor' : 'none'}
                              />
                            ))}
                          </div>
                          <p className="mt-2 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-300">
                            {review.message}
                          </p>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : submittedItem ? (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-3.5 flex items-start gap-2.5 text-xs text-emerald-100">
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <div className="font-semibold">Feedback request sent</div>
                    <p className="text-[11px] text-emerald-200/80 mt-0.5">
                      The feedback service does not provide a browser-readable delivery confirmation.
                    </p>
                  </div>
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
                  <label className="text-[11px] font-medium text-slate-300">Rating</label>
                  <div className="flex items-center gap-1" role="group" aria-label="Feedback rating">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setRating(value)}
                        aria-label={`${value} out of 5`}
                        aria-pressed={rating === value}
                        className="rounded p-1 text-amber-300 hover:bg-amber-400/10 bg-transparent border-none cursor-pointer"
                      >
                        <Star size={16} fill={value <= rating ? 'currentColor' : 'none'} />
                      </button>
                    ))}
                    <span className="ml-1 text-[11px] text-slate-400">{rating}/5</span>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="floating-feedback-name" className="text-[11px] font-medium text-slate-400">
                    Name or email (optional)
                  </label>
                  <input
                    id="floating-feedback-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Anonymous"
                    className="w-full h-9 rounded-lg bg-[#070c17] border border-[#22304e] focus:border-sky-400/60 focus:outline-none px-3 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                {error && (
                  <p className="text-[11px] text-rose-300 leading-snug">{error}</p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="h-9 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer border-none transition-colors"
                >
                  <Send size={13} className={submitting ? 'animate-pulse' : ''} />
                  <span>{submitting ? 'Sending...' : 'Send Feedback'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
