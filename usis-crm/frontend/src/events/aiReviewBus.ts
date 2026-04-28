/**
 * aiReviewBus.ts
 *
 * A tiny in-process event bus that lets DrawingViewer fire a "Review with
 * Local AI" request and ChatBot pick it up — without any prop drilling
 * through App.tsx or DrawingsPage.
 */

export interface AIReviewRequest {
  /** Base-64 PNG data URL of the captured canvas page. */
  dataUrl?: string;
  /** Optional multimodal payload used for lead reviews and richer AI prompts. */
  images?: Array<{ data_url: string; name?: string; mime_type?: string }>;
  /** Human-readable label for the drawing (sheet number + title). */
  drawingLabel: string;
  /** Pre-filled user message sent automatically on open. */
  userMessage: string;
  /** Drawing record ID – passed through to enable "Save Review to Drawing". */
  drawingId?: number;
  /** Optional review context string for bid feasibility prompts. */
  context?: string;
  /** Optional provider override. Default remains local for drawing reviews. */
  provider?: 'xai' | 'local';
  /** Optional mode override. Default remains construction_review for this flow. */
  mode?: 'general' | 'construction_review' | 'code_assistant';
  /** Optional callback invoked after the review response arrives. */
  onSave?: (reviewResult: any) => void | Promise<void>;
}

type AIReviewListener = (req: AIReviewRequest) => void;

const _listeners: Set<AIReviewListener> = new Set();

export const aiReviewBus = {
  /** Subscribe to incoming review requests. Returns an unsubscribe fn. */
  subscribe(fn: AIReviewListener): () => void {
    _listeners.add(fn);
    return () => _listeners.delete(fn);
  },

  /** Emit a review request to all active ChatBot subscribers. */
  emit(req: AIReviewRequest): void {
    _listeners.forEach((fn) => fn(req));
  },
};
