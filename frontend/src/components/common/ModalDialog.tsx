import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  variant?: 'center' | 'bottom-drawer';
  children: React.ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  variant = 'center',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      document.body.classList.add('dialog-open');
    } else {
      if (dialog.open) {
        dialog.close();
      }
      document.body.classList.remove('dialog-open');
    }

    return () => {
      document.body.classList.remove('dialog-open');
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className={`savali-dialog ${variant === 'bottom-drawer' ? 'drawer-bottom' : ''}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 18px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg)',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>{title}</h2>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={20} />
        </button>
      </div>
      <div
        style={{
          padding: '16px 18px 22px',
          overflowY: 'auto',
          maxHeight: 'calc(90dvh - 72px)',
          overscrollBehavior: 'contain',
        }}
      >
        {children}
      </div>
    </dialog>
  );
}
