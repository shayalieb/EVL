import { useId } from 'react';
import { AREAS, PRESETS, SWITCH_GROUPS, areaLevel, matchingPreset, permissionLabel, viewImpliedBy, withAreaLevel } from '../../lib/permissions';

const LEVELS = [['none', 'None'], ['view', 'View'], ['manage', 'Manage']];
const headingClass = 'text-xs font-semibold uppercase tracking-wide text-slate-400';

export default function PermissionsEditor({ value, onChange }) {
  const id = useId();
  const preset = matchingPreset(value);

  return (
    <div className="space-y-4" data-testid="permissions-editor">
      <div>
        <label htmlFor={`${id}-preset`} className="block text-xs font-semibold text-slate-500 mb-1">Role preset</label>
        <select
          id={`${id}-preset`}
          value={preset?.id || 'custom'}
          onChange={(e) => { const next = PRESETS.find((item) => item.id === e.target.value); if (next) onChange({ ...next.permissions }); }}
          data-testid="permissions-preset-select"
          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
        >
          {PRESETS.map((item) => <option key={item.id} value={item.id}>{item.label} — {item.description}</option>)}
          {!preset && <option value="custom">Custom</option>}
        </select>
      </div>

      <div className="space-y-2">
        <p className={headingClass}>Areas</p>
        {AREAS.map((area) => {
          const level = areaLevel(area, value);
          const impliedBy = level === 'manage' ? null : viewImpliedBy(area.view, value);
          return (
            <fieldset key={area.view} className="flex items-center justify-between gap-3">
              <legend className="sr-only">{area.label}</legend>
              <div className="min-w-0 text-sm text-slate-700">
                {area.label}
                {area.hint && <span className="block text-xs text-slate-400">{area.hint}</span>}
                {impliedBy && <span className="block text-xs text-slate-400">View comes with “{permissionLabel(impliedBy)}”</span>}
              </div>
              <div className="flex shrink-0 overflow-hidden rounded-lg border border-slate-300">
                {LEVELS.map(([key, label]) => {
                  const disabled = key === 'none' && !!impliedBy;
                  return (
                    <label key={key} className={`relative min-w-[4rem] px-2 py-1.5 text-center text-xs font-semibold focus-within:ring-2 focus-within:ring-indigo-300 ${level === key ? 'bg-indigo-600 text-white' : disabled ? 'bg-slate-50 text-slate-300' : 'cursor-pointer text-slate-600 hover:bg-slate-50'}`}>
                      <input type="radio" name={`${id}-${area.view}`} className="sr-only" checked={level === key} disabled={disabled} onChange={() => onChange(withAreaLevel(area, key, value))} data-testid={`permission-${area.view}-${key}`} />
                      {label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>

      {SWITCH_GROUPS.map((group) => (
        <div key={group.label} className="space-y-2">
          <p className={headingClass}>{group.label}</p>
          {group.items.map((item) => (
            <label key={item.key} className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={!!value[item.key]} onChange={(e) => onChange({ ...value, [item.key]: e.target.checked })} data-testid={`permission-${item.key}`} />
              {item.label}
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
