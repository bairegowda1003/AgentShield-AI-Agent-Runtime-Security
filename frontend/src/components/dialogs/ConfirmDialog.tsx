import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'success' | 'primary';
  requireNote?: boolean;
  noteLabel?: string;
  notePlaceholder?: string;
  onConfirm: (note: string) => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  requireNote = false,
  noteLabel = 'Reviewer Rationale',
  notePlaceholder = 'Enter decision justification for audit trail...',
  onConfirm,
  onCancel,
}) => {
  const [note, setNote] = useState('');

  useEffect(() => {
    if (open) setNote('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  const confirmBtnClass =
    tone === 'danger' ? 'btn btn-danger' : tone === 'success' ? 'btn btn-success' : 'btn btn-primary';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onCancel();
          }}
        >
          <motion.div
            className="modal-panel"
            role="alertdialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18 }}
          >
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {tone === 'danger' ? (
                  <AlertTriangle size={19} style={{ color: 'var(--status-critical)' }} />
                ) : (
                  <CheckCircle2 size={19} style={{ color: 'var(--accent-primary)' }} />
                )}
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{title}</h2>
              </div>
              <button
                type="button"
                className="topbar-icon-btn"
                onClick={onCancel}
                aria-label="Close dialog"
              >
                <X size={16} />
              </button>
            </div>
            <div className="panel-body">
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{description}</p>
              {requireNote && (
                <div className="form-field" style={{ marginTop: 14 }}>
                  <label className="form-label" htmlFor="confirm-note-input">
                    {noteLabel}
                  </label>
                  <textarea
                    id="confirm-note-input"
                    className="textarea"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={notePlaceholder}
                  />
                </div>
              )}
            </div>
            <div className="panel-footer">
              <button type="button" className="btn btn-secondary" onClick={onCancel}>
                {cancelLabel}
              </button>
              <button
                type="button"
                className={confirmBtnClass}
                disabled={requireNote && note.trim().length < 3}
                onClick={() => onConfirm(note.trim())}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
