"use client";
import Image from "next/image";
import { useEffect, useId, useRef, type ReactNode } from "react";
export function PortalDialog({ open, title, children, onClose, className = "", headerIcon, closeIcon }: { open: boolean; title: string; children: ReactNode; onClose: () => void; className?: string; headerIcon?: string; closeIcon?: string }) {
  const dialog = useRef<HTMLDialogElement>(null); const id = useId();
  useEffect(() => { if (open && !dialog.current?.open) dialog.current?.showModal(); if (!open && dialog.current?.open) dialog.current.close(); }, [open]);
  return <dialog ref={dialog} className={`portal-dialog ${className}`} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose(); }}><header><h2 id={id}>{headerIcon && <Image className="portal-dialog-header-icon" src={headerIcon} width={16} height={16} alt="" unoptimized />}{title}</h2><button type="button" aria-label="Закрыть окно" onClick={onClose}>{closeIcon ? <Image src={closeIcon} width={16} height={16} alt="" unoptimized /> : "×"}</button></header>{children}</dialog>;
}
