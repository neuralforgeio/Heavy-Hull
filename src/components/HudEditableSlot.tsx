import { useRef } from 'react';
import { HUD_MAX_SCALE, HUD_MIN_SCALE, useGameStore } from '../store/useGameStore';
import type { HudPanelId } from '../types/game';

interface HudEditableSlotProps {
  id: HudPanelId;
  label: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Pembungkus HUD agar tiap panel bisa digeser & diperbesar/diperkecil
 * saat mode Edit HUD aktif di Settings.
 */
export function HudEditableSlot({ id, label, className = '', children }: HudEditableSlotProps) {
  const editMode = useGameStore((s) => s.hudEditMode);
  const tr = useGameStore((s) => s.hudTransforms[id]);
  const updateHudTransform = useGameStore((s) => s.updateHudTransform);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editMode) return;
    if ((e.target as HTMLElement).closest('button, input')) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      sx: e.clientX,
      sy: e.clientY,
      ox: tr.x,
      oy: tr.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editMode || !dragRef.current) return;
    const dx = e.clientX - dragRef.current.sx;
    const dy = e.clientY - dragRef.current.sy;
    updateHudTransform(id, {
      x: Math.round(dragRef.current.ox + dx),
      y: Math.round(dragRef.current.oy + dy),
    });
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const style: React.CSSProperties = {
    transform: `translate3d(${tr.x}px, ${tr.y}px, 0) scale(${tr.scale})`,
    transformOrigin: id === 'radar' ? 'top right' : 'bottom center',
  };

  return (
    <div
      className={`hud-slot hud-slot-${id} ${className} ${editMode ? 'is-hud-editing' : ''}`}
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {children}
      {editMode && (
        <div className="hud-edit-bar">
          <span className="hud-edit-label">{label}</span>
          <div className="hud-edit-scale">
            <button
              type="button"
              disabled={tr.scale <= HUD_MIN_SCALE}
              onClick={() => updateHudTransform(id, { scale: tr.scale - 0.08 })}
              aria-label={`Perkecil ${label}`}
            >
              −
            </button>
            <span>{Math.round(tr.scale * 100)}%</span>
            <button
              type="button"
              disabled={tr.scale >= HUD_MAX_SCALE}
              onClick={() => updateHudTransform(id, { scale: tr.scale + 0.08 })}
              aria-label={`Perbesar ${label}`}
            >
              +
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
