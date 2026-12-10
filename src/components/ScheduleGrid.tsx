import {
  AlertTriangle,
  Check,
  CheckCheck,
  Eraser,
  Lock,
  Sun,
  Sunset,
} from 'lucide-react';
import {
  DAYS,
  SEGMENTS,
  type AvailabilityMap,
  type DayKey,
  type OverlapConflict,
  type SegmentKey,
  countSegmentSlots,
  getCellOverlaps,
  groupSlotsByPeriod,
  isSlotAllowedOnDay,
} from '../data/schedules';
import { GridImageActions } from './GridImageActions';

interface ScheduleGridProps {
  segmentKey: SegmentKey;
  availability: AvailabilityMap;
  overlaps: OverlapConflict[];
  readOnly?: boolean;
  onToggleSlot?: (segment: SegmentKey, day: DayKey, slotId: string) => void;
  onToggleDay?: (segment: SegmentKey, day: DayKey) => void;
  onToggleRow?: (segment: SegmentKey, slotId: string) => void;
  onTogglePeriod?: (segment: SegmentKey, period: 'manha' | 'tarde') => void;
  onSelectAllSegment?: (segment: SegmentKey) => void;
  onClearSegment?: (segment: SegmentKey) => void;
}

export function ScheduleGrid({
  segmentKey,
  availability,
  overlaps,
  readOnly = false,
  onToggleSlot,
  onToggleDay,
  onToggleRow,
  onTogglePeriod,
  onSelectAllSegment,
  onClearSegment,
}: ScheduleGridProps) {
  const segment = SEGMENTS[segmentKey];
  const selectedCount = countSegmentSlots(availability, segmentKey);

  const segmentOverlapCount = overlaps.filter(
    (c) => c.segmentA === segmentKey || c.segmentB === segmentKey
  ).length;

  return (
    <div
      data-image-capture
      className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden print-card print-avoid-break"
    >
      {/* Cabeçalho do segmento */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b ${segment.accentBorder} ${segment.accentSoft}`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`text-base font-bold ${segment.accentText}`}>
              {segment.name}
            </h3>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${segment.badgeClasses}`}
            >
              {selectedCount} {selectedCount === 1 ? 'horário marcado' : 'horários marcados'}
            </span>
            {segmentOverlapCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                {segmentOverlapCount}{' '}
                {segmentOverlapCount === 1 ? 'sobreposição' : 'sobreposições'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-0.5">{segment.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <GridImageActions
            fileBaseName={`grade-${segment.shortName}`}
            title={`Grade - ${segment.name}`}
            printLabel="Imprimir Grade"
            compact
          />
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => onSelectAllSegment?.(segmentKey)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5 text-slate-500" />
                Marcar todos
              </button>
              <button
                type="button"
                onClick={() => onClearSegment?.(segmentKey)}
                disabled={selectedCount === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <Eraser className="h-3.5 w-3.5 text-slate-500" />
                Limpar
              </button>
            </>
          )}
        </div>
      </div>

      {!readOnly && (
        <div className="px-5 py-2 bg-slate-50/70 border-b border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 no-print">
          <span>
            Dica: clique em um <strong>dia da semana</strong> ou em um{' '}
            <strong>horário</strong> para marcar/desmarcar toda a coluna ou linha.
          </span>
          {segmentKey === 'infantil' && (
            <span className="text-amber-700 font-medium">
              Horários com faixa coincidente exibem alerta visual (⚠) automaticamente.
            </span>
          )}
        </div>
      )}

      {/* Tabela da grade dividida por turno para impressão e captura por turno */}
      <div className="overflow-x-auto print-scroll-reset">
        {groupSlotsByPeriod(segment.slots).map((periodGroup, pIdx) => {
          const shiftPeriod =
            periodGroup.key === 'manha' || periodGroup.key === 'tarde'
              ? periodGroup.key
              : undefined;
          const allPeriodSelected =
            Boolean(shiftPeriod) &&
            periodGroup.slots.length > 0 &&
            periodGroup.slots.every((ps) =>
              DAYS.filter((d) => isSlotAllowedOnDay(ps, d.key)).every((d) =>
                (availability[segmentKey]?.[d.key] ?? []).includes(ps.id)
              )
            );

          return (
            <div
              key={periodGroup.key}
              data-shift-block
              data-shift-label={
                periodGroup.label
                  ? `${segment.shortName}-${periodGroup.key}`
                  : segment.shortName
              }
              className="print-shift-break"
            >
              <table className="w-full table-fixed border-collapse min-w-[580px] print-table">
                <thead className={pIdx === 0 ? '' : 'hidden print-shift-thead'}>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="py-2.5 px-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 w-[112px] sm:w-[120px]">
                      Horário
                    </th>
                    {DAYS.map((day) => {
                      const dayCount =
                        availability[segmentKey]?.[day.key]?.length ?? 0;
                      const validCount = segment.slots.filter((s) =>
                        isSlotAllowedOnDay(s, day.key)
                      ).length;
                      const allSelected =
                        dayCount === validCount && validCount > 0;

                      return (
                        <th key={day.key} className="py-2.5 px-1.5 text-center">
                          {readOnly ? (
                            <div className="flex flex-col items-center">
                              <span className="text-xs font-bold text-slate-700">
                                {day.short}
                              </span>
                              <span className="text-[10px] font-normal text-slate-400">
                                {dayCount}/{validCount}
                              </span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onToggleDay?.(segmentKey, day.key)}
                              title={`Clique para marcar ou desmarcar toda ${day.label}`}
                              className={`w-full rounded-lg py-1.5 px-1.5 transition cursor-pointer flex flex-col items-center ${
                                allSelected
                                  ? `${segment.accentSoft} ${segment.accentText} ring-1 ring-inset ${segment.accentBorder}`
                                  : 'hover:bg-slate-200/60 text-slate-700'
                              }`}
                            >
                              <span className="text-xs font-bold">
                                {day.short}
                              </span>
                              <span className="text-[10px] font-medium opacity-75">
                                {dayCount}/{validCount}
                              </span>
                            </button>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {periodGroup.label && shiftPeriod && (
                    <tr className="bg-slate-100/80 border-y border-slate-200/80">
                      <td colSpan={DAYS.length + 1} className="py-2 px-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                            {shiftPeriod === 'manha' ? (
                              <>
                                <Sun className="h-3.5 w-3.5 text-amber-500" />
                                Turno da Manhã
                              </>
                            ) : (
                              <>
                                <Sunset className="h-3.5 w-3.5 text-orange-500" />
                                Turno da Tarde
                                {segmentKey === 'fund2' &&
                                  ' (Dia de Dobra – só quarta)'}
                              </>
                            )}
                          </span>
                          {!readOnly && onTogglePeriod && (
                            <button
                              type="button"
                              onClick={() =>
                                onTogglePeriod(segmentKey, shiftPeriod)
                              }
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-indigo-700 transition cursor-pointer no-print"
                            >
                              {allPeriodSelected
                                ? `Desmarcar ${shiftPeriod === 'manha' ? 'manhã' : 'tarde'}`
                                : `Marcar toda a ${shiftPeriod === 'manha' ? 'manhã' : 'tarde'}`}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                  {periodGroup.slots.map((slot) => {
                    const allowedDays = DAYS.filter((d) =>
                      isSlotAllowedOnDay(slot, d.key)
                    );
                    const rowSelectedCount = allowedDays.filter((d) =>
                      (availability[segmentKey]?.[d.key] ?? []).includes(
                        slot.id
                      )
                    ).length;
                    const isDobra = Boolean(slot.note);

                    return (
                      <tr
                        key={slot.id}
                        className={`transition-colors ${
                          isDobra ? 'bg-indigo-50/25' : 'hover:bg-slate-50/70'
                        }`}
                      >
                    {/* Coluna do horário */}
                    <td className="py-2 px-2 align-middle">
                      {readOnly ? (
                        <div>
                          <div className="text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                            {slot.label}
                          </div>
                          {slot.note && (
                            <span className="inline-block mt-0.5 rounded bg-indigo-100 px-1 py-0.5 text-[9px] leading-tight font-semibold text-indigo-700">
                              {slot.note}
                            </span>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onToggleRow?.(segmentKey, slot.id)}
                          title="Clique para marcar ou desmarcar este horário em todos os dias permitidos"
                          className="text-left group w-full rounded-lg py-1 px-1 -mx-1 hover:bg-slate-100 transition cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap group-hover:text-indigo-700">
                              {slot.label}
                            </span>
                            <span className="text-[10px] font-medium text-slate-400 shrink-0">
                              {rowSelectedCount}/{allowedDays.length}
                            </span>
                          </div>
                          {slot.note && (
                            <span className="inline-block mt-0.5 rounded bg-indigo-100 px-1 py-0.5 text-[9px] leading-tight font-semibold text-indigo-700">
                              {slot.note}
                            </span>
                          )}
                        </button>
                      )}
                    </td>

                    {/* Células dos dias */}
                    {DAYS.map((day) => {
                      const allowed = isSlotAllowedOnDay(slot, day.key);
                      const isSelected = (
                        availability[segmentKey]?.[day.key] ?? []
                      ).includes(slot.id);
                      const cellOverlaps = isSelected
                        ? getCellOverlaps(overlaps, segmentKey, day.key, slot.id)
                        : [];
                      const hasOverlap = cellOverlaps.length > 0;

                      if (!allowed) {
                        return (
                          <td key={day.key} className="py-2 px-2 text-center align-middle">
                            <div
                              title="Disponível apenas na quarta-feira (Dia de Dobra)"
                              className="mx-auto flex h-10 w-full items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-100/70 text-slate-400 select-none"
                            >
                              <Lock className="h-3.5 w-3.5 opacity-60" />
                            </div>
                          </td>
                        );
                      }

                      const overlapTooltip = hasOverlap
                        ? `Sobreposição com: ${cellOverlaps
                            .map((c) => {
                              const otherSeg =
                                c.segmentA === segmentKey && c.slotA.id === slot.id
                                  ? c.segmentB
                                  : c.segmentA;
                              const otherSlot =
                                c.segmentA === segmentKey && c.slotA.id === slot.id
                                  ? c.slotB
                                  : c.slotA;
                              return otherSeg === segmentKey
                                ? otherSlot.label
                                : `${SEGMENTS[otherSeg].shortName} ${otherSlot.label}`;
                            })
                            .join(', ')}`
                        : isSelected
                          ? `Disponível em ${day.label} (${slot.label})`
                          : `Marcar disponibilidade em ${day.label} (${slot.label})`;

                      return (
                        <td key={day.key} className="py-2 px-2 text-center align-middle">
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() =>
                              !readOnly && onToggleSlot?.(segmentKey, day.key, slot.id)
                            }
                            title={overlapTooltip}
                            aria-pressed={isSelected}
                            className={`relative mx-auto flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-all ${
                              readOnly ? 'cursor-default' : 'cursor-pointer active:scale-[0.97]'
                            } ${
                              isSelected
                                ? hasOverlap
                                  ? 'border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-300/80 shadow-xs'
                                  : `${segment.accentBg} border-transparent ${segment.accentOnBg} shadow-xs ${
                                      !readOnly ? segment.accentBgHover : ''
                                    }`
                                : `border-slate-200 bg-white text-slate-400 ${
                                    !readOnly
                                      ? 'hover:border-slate-300 hover:bg-slate-50 hover:text-slate-600'
                                      : ''
                                  }`
                            }`}
                          >
                            {isSelected ? (
                              <>
                                {hasOverlap ? (
                                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                ) : (
                                  <Check className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span>Livre</span>
                              </>
                            ) : (
                              <span className="text-[11px] font-normal opacity-60">
                                {readOnly ? '—' : 'Disponível?'}
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          );
        })}
      </div>
    </div>
  );
}
