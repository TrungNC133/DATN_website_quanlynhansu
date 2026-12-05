import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export type SkillsDisplayMode = 'compact' | 'full';

interface SkillChipsCellProps {
  skills: string[] | string | null | undefined;
  mode: SkillsDisplayMode;
  employeeName?: string;
}

/**
 * Chuẩn hóa danh sách kỹ năng chỉ để hiển thị (không sửa dữ liệu gốc):
 * tách theo dấu phẩy, cắt khoảng trắng, bỏ rỗng, bỏ trùng không phân biệt hoa thường.
 */
export function normalizeDisplaySkills(raw: string[] | string | null | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : [raw];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const entry of items) {
    if (entry === null || entry === undefined) continue;
    const parts = String(entry).split(',');
    for (const part of parts) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

export const SkillChipsCell: React.FC<SkillChipsCellProps> = ({
  skills,
  mode,
  employeeName,
}) => {
  const normalized = useMemo(() => normalizeDisplaySkills(skills), [skills]);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const openPopover = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (normalized.length === 0) return;
    if (popoverOpen) {
      setPopoverOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const popoverW = 288;
      const maxLeft = Math.max(12, window.innerWidth - popoverW - 12);
      const left = Math.min(rect.left, maxLeft);
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow > 180 ? rect.bottom + 6 : Math.max(12, rect.top - 170);
      setPopoverPos({ top, left });
    }
    setPopoverOpen(true);
  };

  useEffect(() => {
    if (!popoverOpen) return;

    const handleOutside = (evt: MouseEvent | TouchEvent) => {
      const target = evt.target as Node | null;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setPopoverOpen(false);
      }
    };
    const handleKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        setPopoverOpen(false);
      }
    };
    const handleScrollOrResize = () => {
      setPopoverOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [popoverOpen]);

  if (normalized.length === 0) {
    return (
      <span className="text-xs" style={{ color: 'var(--text-muted, #94a3b8)' }}>
        —
      </span>
    );
  }

  if (mode === 'full') {
    return (
      <div className="flex flex-wrap gap-1 max-w-[260px] max-h-24 overflow-y-auto pr-0.5 custom-scrollbar">
        {normalized.map((skill, idx) => (
          <span
            key={idx}
            title={skill}
            className="inline-block max-w-[130px] truncate text-[10px] font-medium px-2 py-0.5 rounded-full border"
            style={{
              backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
              borderColor: 'var(--border-color, #cbd5e1)',
              color: 'var(--text-secondary, #334155)',
            }}
          >
            {skill}
          </span>
        ))}
      </div>
    );
  }

  const visible = normalized.slice(0, 3);
  const hiddenCount = normalized.length - visible.length;

  return (
    <div
      ref={triggerRef}
      onClick={openPopover}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openPopover(e as unknown as React.MouseEvent);
        }
      }}
      aria-expanded={popoverOpen}
      aria-label={`Xem đầy đủ ${normalized.length} kỹ năng${employeeName ? ` của ${employeeName}` : ''}`}
      className="flex flex-wrap items-center gap-1 max-w-[240px] cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      {visible.map((skill, idx) => (
        <span
          key={idx}
          title={skill}
          className="inline-block max-w-[96px] truncate text-[10px] font-medium px-2 py-0.5 rounded-full border"
          style={{
            backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
            borderColor: 'var(--border-color, #cbd5e1)',
            color: 'var(--text-secondary, #334155)',
          }}
        >
          {skill}
        </span>
      ))}
      {hiddenCount > 0 && (
        <span
          className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full border"
          style={{
            backgroundColor: 'var(--accent, #2563eb)',
            borderColor: 'var(--accent, #2563eb)',
            color: '#ffffff',
          }}
        >
          +{hiddenCount}
        </span>
      )}

      {popoverOpen &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Danh sách kỹ năng đầy đủ"
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[90] w-72 max-h-64 rounded-xl border shadow-2xl flex flex-col overflow-hidden"
            style={{
              top: `${popoverPos.top}px`,
              left: `${popoverPos.left}px`,
              backgroundColor: 'var(--bg-surface, #ffffff)',
              borderColor: 'var(--border-color, #cbd5e1)',
              color: 'var(--text-primary, #0f172a)',
            }}
          >
            <div
              className="px-3 py-2 border-b flex items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--bg-surface-alt, #f8fafc)',
                borderColor: 'var(--border-color, #e2e8f0)',
              }}
            >
              <span className="text-[11px] font-bold truncate">
                Kỹ năng ({normalized.length}){employeeName ? ` — ${employeeName}` : ''}
              </span>
              <button
                type="button"
                onClick={() => setPopoverOpen(false)}
                aria-label="Đóng danh sách kỹ năng"
                className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary, #475569)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-3 overflow-y-auto flex flex-wrap gap-1.5">
              {normalized.map((skill, idx) => (
                <span
                  key={idx}
                  className="inline-block text-[11px] font-medium px-2.5 py-0.5 rounded-full border"
                  style={{
                    backgroundColor: 'var(--bg-surface-alt, #f1f5f9)',
                    borderColor: 'var(--border-color, #cbd5e1)',
                    color: 'var(--text-primary, #0f172a)',
                  }}
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
