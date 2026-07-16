import React, { useState, useEffect } from 'react';
import { MessageSquare, Star, X, Send, CheckCircle2, AlertCircle, Loader2, MessageCircle } from 'lucide-react';
import { usePerspectiveStore } from '../../core/state/usePerspectiveStore';

// Developer/User: Set your Google Apps Script Web App URL here
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbz16NTmC47FMeulcO4jbypN5SJ0V6jikq55oFwPBNGqT0VaklEYXRDy9QOfT-6teRF41A/exec';

interface FeedbackItem {
  timestamp: string;
  name: string;
  rating: number;
  message: string;
}

export const FeedbackWidget: React.FC = () => {
  const { activeCanvasView } = usePerspectiveStore();
  const [isOpen, setIsOpen] = useState(false);

  // Return null if not on the entry dashboard page
  if (activeCanvasView !== 'dashboard') {
    return null;
  }
  const [activeTab, setActiveTab] = useState<'submit' | 'list'>('submit');
  const [name, setName] = useState('');
  const [rating, setRating] = useState(5);
  const [hoveredRating, setHoveredRating] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Fetch all feedbacks
  const fetchFeedbacks = async () => {
    if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes('AKfycbz_')) {
      // Mock / fallback if not configured yet
      setFeedbacks([
        { timestamp: new Date().toISOString(), name: "John Doe", rating: 5, message: "This FPGA IDE is absolutely incredible! Love the RTL gate viewer." },
        { timestamp: new Date(Date.now() - 86400000).toISOString(), name: "Jane Smith", rating: 4, message: "Very nice layout. Would love to see more tutorials for beginners." }
      ]);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(APPS_SCRIPT_URL);
      if (!response.ok) throw new Error('Failed to load feedbacks');
      const data = await response.json();
      if (Array.isArray(data)) {
        setFeedbacks(data.reverse()); // Show newest first
      }
    } catch (err: any) {
      console.error('Error fetching feedbacks:', err);
      setError('Could not retrieve feedbacks. Please ensure your Apps Script URL is deployed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'list') {
      fetchFeedbacks();
    }
  }, [isOpen, activeTab]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;

    setSubmitting(true);
    setError(null);

    const payload = {
      name: name.trim() || 'Anonymous',
      rating,
      message: message.trim()
    };

    try {
      if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes('AKfycbz_')) {
        // Mock submission success if not configured
        await new Promise(resolve => setTimeout(resolve, 800));
        setSubmitSuccess(true);
        setFeedbacks(prev => [{ timestamp: new Date().toISOString(), ...payload }, ...prev]);
        setName('');
        setRating(5);
        setMessage('');
        return;
      }

      const response = await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain',
        },
        body: JSON.stringify(payload)
      });

      setSubmitSuccess(true);
      setName('');
      setRating(5);
      setMessage('');
      
      // Auto switch to list tab after a brief delay to show submission
      setTimeout(() => {
        setSubmitSuccess(false);
        setActiveTab('list');
      }, 1500);

    } catch (err: any) {
      console.error('Error submitting feedback:', err);
      setError('Failed to send feedback. Please try again later.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  return (
    <>
      {/* Floating Action Button */}
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs uppercase tracking-wider shadow-lg hover:shadow-blue-500/25 transition-all active:scale-95 border-none cursor-pointer group"
      >
        <MessageSquare size={16} className="group-hover:rotate-12 transition-transform" />
        <span>Feedback</span>
      </button>

      {/* Dialog Overlay */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-md bg-[#0f172a] border border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[85vh]">
            
            {/* Header */}
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-800 bg-slate-900/50">
              <div className="flex items-center gap-2">
                <MessageCircle size={18} className="text-blue-500" />
                <h3 className="font-extrabold text-sm uppercase tracking-wider text-slate-100">Send Feedback</h3>
              </div>
              <button 
                onClick={() => {
                  setIsOpen(false);
                  setSubmitSuccess(false);
                  setError(null);
                }}
                className="text-slate-400 hover:text-slate-200 transition-colors bg-transparent border-none cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-slate-800 bg-slate-900/30">
              <button
                onClick={() => { setActiveTab('submit'); setError(null); }}
                className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider border-none bg-transparent cursor-pointer transition-colors ${
                  activeTab === 'submit' ? 'text-blue-400 border-b-2 border-solid border-blue-500' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Submit Form
              </button>
              <button
                onClick={() => { setActiveTab('list'); setError(null); }}
                className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider border-none bg-transparent cursor-pointer transition-colors ${
                  activeTab === 'list' ? 'text-blue-400 border-b-2 border-solid border-blue-500' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                View Ratings
              </button>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto p-5">
              {activeTab === 'submit' ? (
                submitSuccess ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center animate-scale-up">
                    <CheckCircle2 size={48} className="text-emerald-500 mb-3" />
                    <h4 className="font-bold text-slate-100 text-base">Thank you for your feedback!</h4>
                    <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                      Your ratings and comments have been recorded in our database.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    {error && (
                      <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
                        <AlertCircle size={14} className="mt-0.5 shrink-0" />
                        <span>{error}</span>
                      </div>
                    )}

                    {/* Name */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Name</label>
                      <input
                        type="text"
                        placeholder="Your Name (Optional)"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-100 text-xs focus:outline-none focus:border-blue-500 transition-colors"
                        disabled={submitting}
                      />
                    </div>

                    {/* Star Rating */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Rating</label>
                      <div className="flex items-center gap-1.5 py-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setRating(star)}
                            onMouseEnter={() => setHoveredRating(star)}
                            onMouseLeave={() => setHoveredRating(null)}
                            className="bg-transparent border-none cursor-pointer p-0 transition-transform hover:scale-110 active:scale-95"
                            disabled={submitting}
                          >
                            <Star
                              size={24}
                              className={`${
                                (hoveredRating !== null ? star <= hoveredRating : star <= rating)
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-600'
                              } transition-colors duration-150`}
                            />
                          </button>
                        ))}
                        <span className="text-xs font-mono text-slate-400 ml-2">
                          ({rating} / 5 Stars)
                        </span>
                      </div>
                    </div>

                    {/* Message */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Message</label>
                      <textarea
                        required
                        rows={4}
                        placeholder="Write your feedback, ideas, or report bugs here..."
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        className="px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-100 text-xs focus:outline-none focus:border-blue-500 transition-colors resize-none leading-relaxed"
                        disabled={submitting}
                      />
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      disabled={submitting || !message.trim()}
                      className="mt-2 flex items-center justify-center gap-2 w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 text-white font-bold text-xs uppercase tracking-wider transition-colors border-none cursor-pointer shadow-md shadow-blue-500/10"
                    >
                      {submitting ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Submitting...</span>
                        </>
                      ) : (
                        <>
                          <Send size={14} />
                          <span>Submit Feedback</span>
                        </>
                      )}
                    </button>
                  </form>
                )
              ) : (
                /* Feedback List Tab */
                <div className="flex flex-col gap-4">
                  {loading ? (
                    <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-2">
                      <Loader2 size={24} className="animate-spin text-blue-500" />
                      <span className="text-[10px] font-extrabold uppercase tracking-wider">Loading Feedback...</span>
                    </div>
                  ) : error ? (
                    <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
                      <AlertCircle size={14} className="mt-0.5 shrink-0" />
                      <span>{error}</span>
                    </div>
                  ) : feedbacks.length === 0 ? (
                    <div className="text-center py-10 text-slate-500 text-xs leading-relaxed">
                      No feedback has been submitted yet. Be the first to share your thoughts!
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {feedbacks.map((item, idx) => (
                        <div key={idx} className="p-3.5 rounded-lg bg-slate-900 border border-slate-800/60 flex flex-col gap-2">
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-extrabold text-slate-200">{item.name}</span>
                            <span className="text-[9px] font-semibold text-slate-500">{formatDate(item.timestamp)}</span>
                          </div>
                          
                          {/* Stars */}
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                size={11}
                                className={star <= item.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-700'}
                              />
                            ))}
                          </div>

                          <p className="text-xs text-slate-400 leading-relaxed break-words font-sans mt-0.5">
                            {item.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/30 text-center">
              <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-widest">
                SS Vision Lab Feedback Portal
              </span>
            </div>

          </div>
        </div>
      )}
    </>
  );
};
