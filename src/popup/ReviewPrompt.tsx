import { useState } from 'preact/hooks';
import { openStoreReview, setReviewState, submitReview } from '../ui/review';

/** One-time star-rating prompt shown in the popup once the usage threshold is met. */
export function ReviewPrompt({ onClose }: { onClose: () => void }) {
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [low, setLow] = useState(false);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const dismiss = () => {
    void setReviewState('dismissed');
    onClose();
  };

  const pick = (value: number) => {
    setStars(value);
    if (value >= 4) {
      void setReviewState('done');
      openStoreReview();
      onClose();
    } else {
      setLow(true);
    }
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      await submitReview(stars, comment.trim());
    } catch {
      /* ignore network errors — rating is best-effort */
    }
    await setReviewState('done');
    setSubmitting(false);
    setDone(true);
    setTimeout(onClose, 1800);
  };

  return (
    <div class="feedback-modal" onClick={(e) => { if (e.currentTarget === e.target) dismiss(); }}>
      <div class="feedback-card">
        <div class="feedback-head">
          <div>
            <div class="title">Enjoying AutoRefreshPage?</div>
            <div class="host">{low ? 'What could we improve?' : 'Rate your experience'}</div>
          </div>
          <button type="button" class="btn ghost" onClick={dismiss}>✕</button>
        </div>
        {done ? (
          <div class="notice">Thanks for helping us improve! 🙌</div>
        ) : (
          <>
            <div style="display:flex;gap:6px;justify-content:center;padding:6px 0 2px;">
              {[1, 2, 3, 4, 5].map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-label={`${v} star${v > 1 ? 's' : ''}`}
                  onMouseEnter={() => setHover(v)}
                  onMouseLeave={() => setHover(0)}
                  onClick={() => pick(v)}
                  style={`font-size:30px;line-height:1;background:none;border:none;cursor:pointer;padding:2px;color:${(hover || stars) >= v ? '#fbbf24' : '#c2c6d2'};transition:color .12s ease;`}
                >
                  ★
                </button>
              ))}
            </div>
            {low && (
              <>
                <label class="field">
                  <textarea
                    class="feedback-textarea"
                    placeholder="Tell us how we can improve…"
                    maxLength={2000}
                    value={comment}
                    onInput={(e) => setComment((e.target as HTMLTextAreaElement).value)}
                  />
                </label>
                <div class="feedback-actions">
                  <button type="button" class="btn ghost" onClick={dismiss} disabled={submitting}>Cancel</button>
                  <button type="button" class="btn primary" onClick={submit} disabled={submitting}>
                    {submitting ? 'Sending…' : 'Send feedback'}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
