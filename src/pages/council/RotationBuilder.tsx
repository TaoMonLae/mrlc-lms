import { useState } from 'react';
import { councilPlanInput, handbookDuties, rotationRows, type CouncilPlanInput } from '../../../shared/council';
import { apiSend } from '../../lib/api';
import { shiftDate, studentName, type Workspace } from './common';
export default function RotationBuilder({ workspace, onSaved }: {
    workspace: Workspace;
    onSaved: (start: string) => void;
}) {
    const freshPlan = (): CouncilPlanInput => ({ name: 'Boarding duties', startDate: workspace.today, endDate: shiftDate(workspace.today, 27), rotationDays: 7, groups: [{ number: 1, name: 'Team 1', studentIds: [] }, { number: 2, name: 'Team 2', studentIds: [] }], duties: handbookDuties.map(d => ({ ...d })) });
    const [plan, setPlan] = useState(freshPlan);
    const [search, setSearch] = useState(''), [selected, setSelected] = useState<string[]>([]), [groupCount, setGroupCount] = useState(8);
    const [preview, setPreview] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const change = (next: CouncilPlanInput) => { setPlan(next); setPreview(false); setError(''); };
    const candidates = workspace.students.filter(s => `${studentName(s)} ${s.studentCode}`.toLowerCase().includes(search.toLowerCase()));
    const updateGroup = (i: number, update: Partial<CouncilPlanInput['groups'][number]>) => change({ ...plan, groups: plan.groups.map((g, n) => i === n ? { ...g, ...update } : g) });
    const parsed = councilPlanInput.safeParse(plan);
    function reuseRotation(id: string) {
        const saved = workspace.plans.find(item => item.id === id);
        const next = saved ? saved.config : freshPlan();
        change({ ...next, startDate: plan.startDate, endDate: plan.endDate });
        setSelected([]);
        setSearch('');
        setGroupCount(next.groups.length);
    }
    return <section><div className="council-toolbar"><div><h2>Build the next rotation</h2><p>Name the teams, assign students and review the weekly handover before publishing.</p></div><label>Reuse a rotation<select defaultValue="" onChange={e => reuseRotation(e.target.value)}><option value="">Start fresh</option>{workspace.plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
  <div className="council-controls"><label className="council-grow">Rotation name<input maxLength={100} value={plan.name} onChange={e => change({ ...plan, name: e.target.value })}/></label><label>First day<input type="date" min={workspace.today} value={plan.startDate} onChange={e => change({ ...plan, startDate: e.target.value })}/></label><label>Last day<input type="date" min={plan.startDate} value={plan.endDate} onChange={e => change({ ...plan, endDate: e.target.value })}/></label></div>
  <div className="council-builder"><aside><h3>Divide students into teams</h3><label>Find students<input type="search" placeholder="Name or student number" value={search} onChange={e => setSearch(e.target.value)}/></label><div className="council-controls"><button onClick={() => setSelected(current => [...new Set([...current, ...candidates.map(s => s.id)])])}>Select shown</button><button onClick={() => setSelected([])}>Clear selection</button></div><div className="council-students">{candidates.map(s => <label className="council-check" key={s.id}><input type="checkbox" checked={selected.includes(s.id)} onChange={e => setSelected(e.target.checked ? [...selected, s.id] : selected.filter(id => id !== s.id))}/><span>{studentName(s)}<small>{s.studentCode} · {s.boardingType === 'BOARDING' ? 'Boarding' : 'Day student'}</small></span></label>)}</div><label>Number of teams<input type="number" min={1} max={50} value={groupCount} onChange={e => setGroupCount(Number(e.target.value))}/></label><button disabled={!selected.length || groupCount < 1 || groupCount > 50 || !Number.isInteger(groupCount) || groupCount > selected.length} onClick={() => change({ ...plan, groups: Array.from({ length: groupCount }, (_, i) => ({ number: i + 1, name: `Team ${i + 1}`, studentIds: selected.filter((_, n) => n % groupCount === i) })) })}>Divide {selected.length} students evenly</button><p className="council-footnote">{groupCount > selected.length ? 'Select at least one student per team or reduce the number of teams.' : 'Dividing students replaces the draft teams. Review each team before publishing.'}</p></aside>
  <div><h3>Teams</h3>{plan.groups.map((group, i) => <fieldset key={i}><legend>Team {i + 1}</legend><div className="council-controls"><label>Group number<input type="number" min={1} max={999} value={group.number} onChange={e => updateGroup(i, { number: Number(e.target.value) })}/></label><label className="council-grow">Group name<input maxLength={100} value={group.name} onChange={e => updateGroup(i, { name: e.target.value })}/></label><button onClick={() => change({ ...plan, groups: plan.groups.filter((_, n) => n !== i) })}>Remove team</button></div><ul className="council-members">{group.studentIds.map(id => <li key={id}>{studentName(workspace.students.find(s => s.id === id) || { id, studentCode: 'Unavailable student', boardingType: '' })}<button aria-label={`Remove ${workspace.students.find(s => s.id === id) ? studentName(workspace.students.find(s => s.id === id)!) : 'student'} from ${group.name}`} onClick={() => updateGroup(i, { studentIds: group.studentIds.filter(x => x !== id) })}>Remove</button></li>)}</ul><label>Add a member<select value="" onChange={e => { if (e.target.value)
        updateGroup(i, { studentIds: [...group.studentIds, e.target.value] }); }}><option value="">Choose an unassigned student</option>{workspace.students.filter(s => !plan.groups.some(g => g.studentIds.includes(s.id))).map(s => <option key={s.id} value={s.id}>{studentName(s)} · {s.studentCode}</option>)}</select></label></fieldset>)}<button disabled={plan.groups.length >= 50} onClick={() => change({ ...plan, groups: [...plan.groups, { number: Math.max(0, ...plan.groups.map(g => g.number)) + 1, name: `Team ${plan.groups.length + 1}`, studentIds: [] }] })}>Add team</button></div></div>
  <h3>Duty slots</h3><p>Each slot goes to a different team for seven days, then moves to the next team by group number. Use separate slots for different areas or meal teams.</p><div className="council-duty-editor">{plan.duties.map((d, i) => { const update = (values: Partial<typeof d>) => change({ ...plan, duties: plan.duties.map((old, n) => i === n ? { ...old, ...values } : old) }); return <fieldset key={i}><legend>Duty slot {i + 1}</legend><div className="council-controls"><label>Duty number<input type="number" min={1} max={999} value={d.number} onChange={e => update({ number: Number(e.target.value) })}/></label><label className="council-grow">Duty name<input maxLength={100} value={d.name} onChange={e => update({ name: e.target.value })}/></label><label>Type<select value={d.type} onChange={e => update({ type: e.target.value as typeof d.type })}><option value="COOKING">Cooking</option><option value="CLEANING">Cleaning</option></select></label><button onClick={() => change({ ...plan, duties: plan.duties.filter((_, n) => i !== n) })}>Remove duty</button></div><label>Instructions<textarea maxLength={2000} value={d.instructions} onChange={e => update({ instructions: e.target.value })}/></label></fieldset>; })}</div><button disabled={plan.duties.length >= 30} onClick={() => change({ ...plan, duties: [...plan.duties, { number: Math.max(0, ...plan.duties.map(d => d.number)) + 1, name: 'Cleaning area', type: 'CLEANING', instructions: handbookDuties[1].instructions }] })}>Add duty slot</button>
  <div className="council-publish"><p>Publishing creates shared daily records. Teams and instructions are preserved with this rotation. A new rotation can reuse this setup for a later period.</p>{error && <p role="alert">{error}</p>}{!preview ? <button className="primary" onClick={() => { if (!parsed.success)
        setError(parsed.error.issues[0].message);
    else
        setPreview(true); }}>Review rotation</button> : parsed.success && <><h3>Weekly handovers</h3><ul className="council-preview">{rotationRows(parsed.data).filter(r => (Date.parse(r.date) - Date.parse(plan.startDate)) / 86400000 % 7 === 0).map(r => <li key={`${r.date}-${r.duty.number}`}><time>{r.date}</time><span>Duty {r.duty.number} · {r.duty.name}</span><strong>Group {r.group.number} · {r.group.name}</strong></li>)}</ul><button className="primary" disabled={busy} onClick={async () => { setBusy(true); setError(''); try {
        await apiSend('/api/council/plans', 'POST', parsed.data);
        onSaved(parsed.data.startDate);
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }}>{busy ? 'Publishing…' : 'Publish rotation'}</button></>}</div>
  </section>;
}
